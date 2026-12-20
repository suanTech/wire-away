import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one, openPgTestDb } from '#lib/server/db/test-db.ts';
import { seedInvite as insertInvite } from '#lib/server/db/test-seed.ts';
import { createInviteService, type InviteService } from '#lib/server/invites/service.ts';
import { createInviteStore } from '#lib/server/invites/store.ts';
import { testDeps } from '#lib/server/invites/test-deps.ts';
import { describeSignIn } from './sign-in.cases';
import { createTestAuth } from './test-auth';

const url = inject('testDatabaseUrl');
const ci = inject('ci');

it.runIf(ci)('has a real Postgres to test against in CI', () => {
	expect(url, 'TEST_DATABASE_URL must be set in CI').not.toBe('');
});

describe.skipIf(url === '')('Google sign-in on real Postgres', () => {
	describeSignIn(
		'invite-only sign-in with adapter transactions',
		() => openPgTestDb(url, ci),
		true
	);

	describe('transactions and races', () => {
		let db: Db;
		let invites: InviteService;
		let signInWithGoogle: ReturnType<typeof createTestAuth>['signInWithGoogle'];
		let reset: () => Promise<void>;
		let close: () => Promise<void>;

		beforeAll(async () => {
			({ db, reset, close } = await openPgTestDb(url, ci));
			invites = createInviteService(createInviteStore(db), testDeps().deps);
			({ signInWithGoogle } = createTestAuth(db, invites));
		});

		afterEach(async () => {
			await reset();
		});

		afterAll(async () => {
			await close();
		});

		const seedWorkshop = async (name: string) =>
			one(await db.insert(s.workshops).values({ name }).returning());

		it('keeps one account for a legacy user signing in with many subs at once', async () => {
			const workshop = await seedWorkshop('A');
			const user = one(
				await db
					.insert(s.users)
					.values({ email: 'legacy@example.com', name: 'Legacy', emailVerified: true })
					.returning()
			);
			await db
				.insert(s.memberships)
				.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });

			const results = await Promise.all(
				Array.from({ length: 6 }, (_, i) =>
					signInWithGoogle('legacy@example.com', { sub: `sub-${String(i)}` })
				)
			);

			expect(await db.select().from(s.accounts)).toHaveLength(1);
			expect(results.filter((result) => result.data !== null)).toHaveLength(1);
			expect(await db.select().from(s.sessions)).toHaveLength(1);
		});

		it('keeps one account for a new invited email signing in with two subs at once', async () => {
			const workshop = await seedWorkshop('A');
			await insertInvite(db, { workshopId: workshop.id, email: 'z@example.com', role: 'reviewer' });

			await Promise.all([
				signInWithGoogle('z@example.com', { sub: 'A' }),
				signInWithGoogle('z@example.com', { sub: 'B' })
			]);

			expect(await db.select().from(s.accounts)).toHaveLength(1);
			expect(await db.select().from(s.users)).toHaveLength(1);
		});

		it('releases sessions and the account when the last two memberships go at once', async () => {
			const first = await seedWorkshop('A');
			const second = await seedWorkshop('B');
			await insertInvite(db, { workshopId: first.id, email: 'x@example.com', role: 'reviewer' });
			await insertInvite(db, { workshopId: second.id, email: 'x@example.com', role: 'reviewer' });
			const signedIn = await signInWithGoogle('x@example.com');
			const userId = signedIn.data?.user.id ?? '';

			await Promise.all([
				invites.removeMember(first.id, userId),
				invites.removeMember(second.id, userId)
			]);

			expect(await db.select().from(s.memberships)).toStrictEqual([]);
			expect(await db.select().from(s.sessions)).toStrictEqual([]);
			expect(await db.select().from(s.accounts)).toStrictEqual([]);
		});

		it('still removes a raced session when accepting invites throws', async () => {
			const workshop = await seedWorkshop('A');
			await insertInvite(db, { workshopId: workshop.id, email: 'w@example.com', role: 'reviewer' });
			const first = await signInWithGoogle('w@example.com');
			const userId = first.data?.user.id ?? '';
			await invites.removeMember(workshop.id, userId);
			await insertInvite(db, { workshopId: workshop.id, email: 'w@example.com', role: 'reviewer' });
			const failing = createTestAuth(db, {
				...invites,
				hasAccess: () => Promise.resolve(true),
				mayBindAccount: () => Promise.resolve(true),
				acceptOnSignIn: () => Promise.reject(new Error('accept failed'))
			});
			await db.delete(s.invites);

			await failing.signInWithGoogle('w@example.com').catch(() => null);

			expect(await db.select().from(s.sessions)).toStrictEqual([]);
		});

		it('never leaves a session behind when sign-in races removal', async () => {
			const workshop = await seedWorkshop('A');
			await insertInvite(db, { workshopId: workshop.id, email: 'y@example.com', role: 'reviewer' });
			const signedIn = await signInWithGoogle('y@example.com');
			const userId = signedIn.data?.user.id ?? '';
			const survived: number[] = [];

			for (let i = 0; i < 100; i++) {
				await invites.revokeSessions(userId);
				await db
					.insert(s.memberships)
					.values({ userId, workshopId: workshop.id, role: 'reviewer' })
					.onConflictDoNothing();
				await Promise.all([
					signInWithGoogle('y@example.com'),
					invites.removeMember(workshop.id, userId)
				]);
				survived.push((await db.select().from(s.sessions)).length);
			}

			expect(survived.filter((count) => count > 0)).toStrictEqual([]);
		});

		async function seedInvite(email: string) {
			const workshop = one(
				await db.insert(s.workshops).values({ name: 'Acme Panels' }).returning()
			);
			const invite = await insertInvite(db, { workshopId: workshop.id, email, role: 'reviewer' });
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
});
