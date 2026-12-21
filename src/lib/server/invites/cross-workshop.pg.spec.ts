import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Actor } from '#lib/server/auth/actor.ts';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one, openPgTestDb } from '#lib/server/db/test-db.ts';
import { createInviteService } from './service.ts';
import { createInviteStore } from './store.ts';
import { testDeps } from './test-deps.ts';

const url = inject('testDatabaseUrl');
const ci = inject('ci');
const rounds = 30;

describe.runIf(url !== '')('one workshop per user under concurrency', () => {
	let db: Db;
	let reset: () => Promise<void>;
	let close: () => Promise<void>;

	beforeAll(async () => {
		({ db, reset, close } = await openPgTestDb(url, ci));
		await reset();
	});

	afterEach(async () => {
		await reset();
	});

	afterAll(async () => {
		await close();
	});

	async function approverOf(name: string) {
		const workshop = one(await db.insert(s.workshops).values({ name }).returning());
		const user = one(
			await db
				.insert(s.users)
				.values({ email: `${name.toLowerCase()}@example.com`, name, emailVerified: true })
				.returning()
		);
		await db
			.insert(s.memberships)
			.values({ userId: user.id, workshopId: workshop.id, role: 'approver' });
		return { actor: { userId: user.id } as Actor, workshop };
	}

	it('lets only one of two workshops invite the same address at the same time', async () => {
		const service = createInviteService(createInviteStore(db), testDeps().deps);
		const first = await approverOf('Alpha');
		const second = await approverOf('Beta');
		const outcomes: string[] = [];

		for (let round = 0; round < rounds; round += 1) {
			const email = `target${String(round)}@example.com`;
			const results = await Promise.allSettled([
				service.invite(first.actor, { email, role: 'reviewer' }),
				service.invite(second.actor, { email, role: 'reviewer' })
			]);
			const pending = (await db.select().from(s.invites)).filter(
				(invite) => invite.email === email
			);
			outcomes.push(
				`${results
					.map((result) => result.status)
					.sort()
					.join('+')}:${String(pending.length)}`
			);
		}

		expect(outcomes.filter((outcome) => outcome !== 'fulfilled+rejected:1')).toStrictEqual([]);
	});

	it('never leaves a user both a member and invited elsewhere when sign-in races an invite', async () => {
		const service = createInviteService(createInviteStore(db), testDeps().deps);
		const first = await approverOf('Alpha');
		const second = await approverOf('Beta');
		const counts: number[] = [];

		for (let round = 0; round < rounds; round += 1) {
			const email = `racer${String(round)}@example.com`;
			await service.invite(first.actor, { email, role: 'reviewer' });
			const user = one(
				await db.insert(s.users).values({ email, name: 'Racer', emailVerified: true }).returning()
			);

			await Promise.allSettled([
				service.acceptOnSignIn(user.id),
				service.invite(second.actor, { email, role: 'reviewer' })
			]);

			const memberships = await db.select().from(s.memberships);
			const pending = (await db.select().from(s.invites)).filter(
				(invite) => invite.email === email && invite.acceptedAt === null
			);
			counts.push(
				memberships.filter((member) => member.userId === user.id).length + pending.length
			);
		}

		expect(counts.filter((count) => count > 1)).toStrictEqual([]);
	});

	it('lets only one bootstrap or invite claim an address at once', async () => {
		const service = createInviteService(createInviteStore(db), testDeps().deps);
		const boss = await approverOf('Alpha');
		const outcomes: number[] = [];

		for (let round = 0; round < rounds; round += 1) {
			const email = `boot${String(round)}@example.com`;
			await Promise.allSettled([
				service.bootstrapApprover({ workshop: `Shop ${String(round)}`, email }),
				service.invite(boss.actor, { email, role: 'reviewer' })
			]);
			outcomes.push(
				(await db.select().from(s.invites)).filter((invite) => invite.email === email).length
			);
		}

		expect(outcomes.filter((count) => count !== 1)).toStrictEqual([]);
	});
});
