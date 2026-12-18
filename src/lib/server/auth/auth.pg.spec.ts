import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one, openPgTestDb } from '#lib/server/db/test-db.ts';
import { createInviteService, type InviteService } from '#lib/server/invites/service.ts';
import { createInviteStore } from '#lib/server/invites/store.ts';
import { createTestAuth } from './test-auth';

const url = inject('testDatabaseUrl');
const ci = inject('ci');

it.runIf(ci)('has a real Postgres to test against in CI', () => {
	expect(url, 'TEST_DATABASE_URL must be set in CI').not.toBe('');
});

describe.skipIf(url === '')('Google sign-in on real Postgres', () => {
	let db: Db;
	let invites: InviteService;
	let signInWithGoogle: ReturnType<typeof createTestAuth>['signInWithGoogle'];
	let reset: () => Promise<void>;
	let close: () => Promise<void>;

	beforeAll(async () => {
		({ db, reset, close } = await openPgTestDb(url, ci));
		invites = createInviteService(createInviteStore(db));
		({ signInWithGoogle } = createTestAuth(db, invites));
	});

	afterEach(async () => {
		await reset();
	});

	afterAll(async () => {
		await close();
	});

	async function seedInvite(email: string) {
		const workshop = one(await db.insert(s.workshops).values({ name: 'Acme Panels' }).returning());
		const invite = await invites.invite({ workshopId: workshop.id, email, role: 'reviewer' });
		return { workshop, invite };
	}

	it('has the membership and the accepted invite by the time sign-in returns', async () => {
		const { workshop, invite } = await seedInvite('new@example.com');

		const result = await signInWithGoogle('new@example.com');

		expect(result.error).toBeNull();
		const user = one(await db.select().from(s.users));
		expect(result.data?.user.id).toBe(user.id);
		expect(await db.select().from(s.memberships)).toStrictEqual([
			expect.objectContaining({ userId: user.id, workshopId: workshop.id })
		]);
		const accepted = one(await db.select().from(s.invites).where(eq(s.invites.id, invite.id)));
		expect(accepted.acceptedAt).toBeInstanceOf(Date);
		expect(await db.select().from(s.accounts)).toHaveLength(1);
		expect(await db.select().from(s.sessions)).toHaveLength(1);
	});

	it('leaves no user behind when creating the account fails', async () => {
		await seedInvite('atomic@example.com');
		const failing = createTestAuth(db, invites, {
			plugins: [
				{
					id: 'failing-account',
					init: () => ({
						options: {
							databaseHooks: {
								account: {
									create: {
										before: () => {
											throw new Error('account insert failed');
										}
									}
								}
							}
						}
					})
				}
			]
		});

		const result = await failing.signInWithGoogle('atomic@example.com');

		expect(result.data).toBeNull();
		expect(await db.select().from(s.users)).toStrictEqual([]);
		expect(await db.select().from(s.accounts)).toStrictEqual([]);
	});

	it('creates one user, one membership and one accepted invite for concurrent sign-ins', async () => {
		await seedInvite('race@example.com');

		const results = await Promise.all(
			Array.from({ length: 4 }, () => signInWithGoogle('race@example.com'))
		);

		expect(results.some((result) => result.error === null)).toBe(true);
		expect(await db.select().from(s.users)).toHaveLength(1);
		expect(await db.select().from(s.accounts)).toHaveLength(1);
		expect(await db.select().from(s.memberships)).toHaveLength(1);
		const invite = one(await db.select().from(s.invites));
		expect(invite.acceptedAt).toBeInstanceOf(Date);
	});
});
