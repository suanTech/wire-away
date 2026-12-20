import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one, openPgTestDb } from '#lib/server/db/test-db.ts';
import { seedInvite } from '#lib/server/db/test-seed.ts';
import { createInviteService } from './service.ts';
import { createInviteStore } from './store.ts';
import { testDeps } from './test-deps.ts';

const url = inject('testDatabaseUrl');
const ci = inject('ci');

it.runIf(ci)('has a real Postgres to test against in CI', () => {
	expect(url, 'TEST_DATABASE_URL must be set in CI').not.toBe('');
});

describe.runIf(url !== '')('bootstrap on real Postgres', () => {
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

	const seedWorkshop = async () =>
		one(await db.insert(s.workshops).values({ name: 'Acme' }).returning());

	it('ends in exactly one valid state when a first approver signs in during a replacing bootstrap', async () => {
		const states: string[] = [];

		for (let round = 0; round < 30; round += 1) {
			const workshop = await seedWorkshop();
			await seedInvite(db, {
				workshopId: workshop.id,
				email: 'first@example.com',
				role: 'approver'
			});
			const user = one(
				await db
					.insert(s.users)
					.values({ email: 'first@example.com', name: 'First', emailVerified: true })
					.returning()
			);
			const service = createInviteService(createInviteStore(db), testDeps().deps);

			const [, replaced] = await Promise.allSettled([
				service.acceptOnSignIn(user.id),
				service.bootstrapApprover({ workshop: workshop.id, email: 'second@example.com' })
			]);

			const roles = (await db.select().from(s.memberships)).map((member) => member.role);
			const pending = (await db.select().from(s.invites))
				.filter((invite) => invite.acceptedAt === null)
				.map((invite) => invite.email);
			states.push(`${roles.join(',') || 'none'}|${replaced.status}|${pending.join(',')}`);
			await reset();
		}

		const valid = ['approver|rejected|', 'none|fulfilled|second@example.com'];
		expect(states.filter((state) => !valid.includes(state))).toStrictEqual([]);
		expect(states).toHaveLength(30);
	});

	it('leaves one pending approver invite after two concurrent bootstraps', async () => {
		const workshop = await seedWorkshop();
		const service = createInviteService(createInviteStore(db), testDeps().deps);

		await Promise.all([
			service.bootstrapApprover({ workshop: workshop.id, email: 'one@example.com' }),
			service.bootstrapApprover({ workshop: workshop.id, email: 'two@example.com' })
		]);

		const pending = (await db.select().from(s.invites)).filter(
			(invite) => invite.role === 'approver' && invite.acceptedAt === null
		);
		expect(pending).toHaveLength(1);
	});

	it('creates one workshop when two bootstraps use the same new name at once', async () => {
		const service = createInviteService(createInviteStore(db), testDeps().deps);

		await Promise.all([
			service.bootstrapApprover({ workshop: 'NewCo', email: 'a@example.com' }),
			service.bootstrapApprover({ workshop: ' newco', email: 'b@example.com' })
		]);

		expect(await db.select().from(s.workshops)).toHaveLength(1);
		const pending = (await db.select().from(s.invites)).filter(
			(invite) => invite.acceptedAt === null
		);
		expect(pending).toHaveLength(1);
	});

	it('sends the email only after the invite is committed', async () => {
		const workshop = await seedWorkshop();
		const seen: number[] = [];
		const { deps } = testDeps();
		const service = createInviteService(createInviteStore(db), {
			...deps,
			mailer: {
				send: async () => {
					seen.push((await db.select().from(s.invites)).length);
				}
			}
		});

		await service.bootstrapApprover({ workshop: workshop.id, email: 'first@example.com' });

		expect(seen).toStrictEqual([1]);
	});

	it('sees the invite from a separate connection when an approver invites', async () => {
		const workshop = await seedWorkshop();
		const boss = one(
			await db
				.insert(s.users)
				.values({ email: 'boss@example.com', name: 'Boss', emailVerified: true })
				.returning()
		);
		await db
			.insert(s.memberships)
			.values({ userId: boss.id, workshopId: workshop.id, role: 'approver' });
		const seen: number[] = [];
		const { deps } = testDeps();
		const service = createInviteService(createInviteStore(db), {
			...deps,
			mailer: {
				send: async () => {
					seen.push((await db.select().from(s.invites)).length);
				}
			}
		});

		await service.invite({ userId: boss.id } as Parameters<typeof service.invite>[0], {
			email: 'new@example.com',
			role: 'reviewer'
		});

		expect(seen).toStrictEqual([1]);
	});
});
