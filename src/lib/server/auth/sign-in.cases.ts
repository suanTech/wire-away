import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one } from '#lib/server/db/test-db.ts';
import { seedInvite } from '#lib/server/db/test-seed.ts';
import { createInviteService, type InviteService } from '#lib/server/invites/service.ts';
import { createInviteStore } from '#lib/server/invites/store.ts';
import { testDeps } from '#lib/server/invites/test-deps.ts';
import type { Auth } from './auth';
import { createTestAuth } from './test-auth';

type Opened = { db: Db; reset: () => Promise<void>; close: () => Promise<void> };

export function describeSignIn(label: string, open: () => Promise<Opened>, transaction: boolean) {
	describe.each([label])('%s', () => {
		let db: Db;
		let auth: Auth;
		let signInWithGoogle: ReturnType<typeof createTestAuth>['signInWithGoogle'];
		let sessionHeaders: ReturnType<typeof createTestAuth>['sessionHeaders'];
		let invites: InviteService;
		let reset: () => Promise<void>;
		let close: () => Promise<void>;

		beforeAll(async () => {
			({ db, reset, close } = await open());
			invites = createInviteService(createInviteStore(db), testDeps().deps);
			({ auth, signInWithGoogle, sessionHeaders } = createTestAuth(db, invites, {
				transaction
			}));
		});

		afterEach(async () => {
			await reset();
		});

		afterAll(async () => {
			await close();
		});

		async function seedWorkshop(name = 'Acme Panels') {
			return one(await db.insert(s.workshops).values({ name }).returning());
		}

		it('rejects an uninvited Google account without creating a user', async () => {
			const workshop = await seedWorkshop();
			await seedInvite(db, {
				workshopId: workshop.id,
				email: 'invited@example.com',
				role: 'reviewer'
			});

			const result = await signInWithGoogle('stranger@example.com');

			expect(result.error).toBe('unable to create user');
			expect(result.data).toBeNull();
			expect(await db.select().from(s.users)).toStrictEqual([]);
			expect(await db.select().from(s.accounts)).toStrictEqual([]);
			expect(await db.select().from(s.sessions)).toStrictEqual([]);
		});

		it('rejects an invited email that Google has not verified', async () => {
			const workshop = await seedWorkshop();
			await seedInvite(db, {
				workshopId: workshop.id,
				email: 'invited@example.com',
				role: 'reviewer'
			});

			const result = await signInWithGoogle('invited@example.com', { verified: false });

			expect(result.error).toBe('unable to create user');
			expect(await db.select().from(s.users)).toStrictEqual([]);
		});

		it('creates the user, membership and session for an invited email and accepts the invite', async () => {
			const workshop = await seedWorkshop();
			const invite = await seedInvite(db, {
				workshopId: workshop.id,
				email: 'approver@example.com',
				role: 'approver'
			});

			const result = await signInWithGoogle('approver@example.com');

			expect(result.error).toBeNull();
			const user = one(await db.select().from(s.users));
			expect(user.email).toBe('approver@example.com');
			expect(user.emailVerified).toBe(true);
			expect(result.data?.user.id).toBe(user.id);
			expect(
				await db
					.select({ workshopId: s.memberships.workshopId, role: s.memberships.role })
					.from(s.memberships)
					.where(eq(s.memberships.userId, user.id))
			).toStrictEqual([{ workshopId: workshop.id, role: 'approver' }]);
			const accepted = one(await db.select().from(s.invites).where(eq(s.invites.id, invite.id)));
			expect(accepted.acceptedAt).toBeInstanceOf(Date);
			const account = one(await db.select().from(s.accounts));
			expect(account).toMatchObject({ userId: user.id, providerId: 'google' });
			const session = one(await db.select().from(s.sessions));
			expect(session.userId).toBe(user.id);
		});

		it('creates memberships for every workshop that invited the email', async () => {
			const first = await seedWorkshop('First');
			const second = await seedWorkshop('Second');
			await seedInvite(db, { workshopId: first.id, email: 'both@example.com', role: 'reviewer' });
			await seedInvite(db, { workshopId: second.id, email: 'both@example.com', role: 'approver' });

			await signInWithGoogle('both@example.com');

			const rows = await db
				.select({ workshopId: s.memberships.workshopId, role: s.memberships.role })
				.from(s.memberships);
			expect(rows.toSorted((a, b) => a.role.localeCompare(b.role))).toStrictEqual([
				{ workshopId: second.id, role: 'approver' },
				{ workshopId: first.id, role: 'reviewer' }
			]);
		});

		it('signs a returning user in again without duplicating the user or membership', async () => {
			const workshop = await seedWorkshop();
			await seedInvite(db, {
				workshopId: workshop.id,
				email: 'again@example.com',
				role: 'reviewer'
			});

			const first = await signInWithGoogle('again@example.com');
			const second = await signInWithGoogle('again@example.com');

			expect(second.error).toBeNull();
			expect(second.isRegister).toBe(false);
			expect(second.data?.user.id).toBe(first.data?.user.id);
			expect(await db.select().from(s.users)).toHaveLength(1);
			expect(await db.select().from(s.memberships)).toHaveLength(1);
			expect(await db.select().from(s.sessions)).toHaveLength(2);
		});

		it('matches invites to Google emails case-insensitively', async () => {
			const workshop = await seedWorkshop();
			const invite = await seedInvite(db, {
				workshopId: workshop.id,
				email: '  Mixed.Case@Example.COM ',
				role: 'reviewer'
			});
			expect(invite.email).toBe('mixed.case@example.com');

			const result = await signInWithGoogle('MIXED.case@example.com');

			expect(result.error).toBeNull();
			const user = one(await db.select().from(s.users));
			expect(user.email).toBe('mixed.case@example.com');
			expect(await db.select().from(s.memberships)).toStrictEqual([
				expect.objectContaining({ userId: user.id, workshopId: workshop.id, role: 'reviewer' })
			]);
		});

		it('refuses a session to a removed user and drops the old one', async () => {
			const workshop = await seedWorkshop();
			await seedInvite(db, {
				workshopId: workshop.id,
				email: 'removed@example.com',
				role: 'reviewer'
			});
			const first = await signInWithGoogle('removed@example.com');
			expect(first.error).toBeNull();
			const user = one(await db.select().from(s.users));

			await invites.removeMember(workshop.id, user.id);
			expect(await db.select().from(s.sessions)).toStrictEqual([]);
			const again = await signInWithGoogle('removed@example.com');

			expect(again.error).toBe('unable to link account');
			expect(again.data).toBeNull();
			expect(await db.select().from(s.sessions)).toStrictEqual([]);
			expect(await db.select().from(s.accounts)).toStrictEqual([]);
			expect(await db.select().from(s.users)).toHaveLength(1);
		});

		it('lets a removed user back in after a new invite and keeps the same user row', async () => {
			const workshop = await seedWorkshop();
			await seedInvite(db, {
				workshopId: workshop.id,
				email: 'back@example.com',
				role: 'reviewer'
			});
			const first = await signInWithGoogle('back@example.com');
			await invites.removeMember(workshop.id, one(await db.select().from(s.users)).id);
			await seedInvite(db, {
				workshopId: workshop.id,
				email: 'back@example.com',
				role: 'approver'
			});

			const again = await signInWithGoogle('back@example.com');

			expect(again.error).toBeNull();
			expect(again.data?.user.id).toBe(first.data?.user.id);
			expect(await db.select().from(s.users)).toHaveLength(1);
			expect(await db.select().from(s.accounts)).toHaveLength(1);
			expect(await db.select({ role: s.memberships.role }).from(s.memberships)).toStrictEqual([
				{ role: 'approver' }
			]);
		});

		it('refuses an uninvited email that matches a user with no memberships and no account', async () => {
			await db
				.insert(s.users)
				.values({ email: 'idle@example.com', name: 'Idle', emailVerified: true });

			const result = await signInWithGoogle('idle@example.com');

			expect(result.data).toBeNull();
			expect(await db.select().from(s.accounts)).toStrictEqual([]);
			expect(await db.select().from(s.sessions)).toStrictEqual([]);
		});

		it('gives an unverified email that matches an existing user no link and no session', async () => {
			const workshop = await seedWorkshop();
			const user = one(
				await db
					.insert(s.users)
					.values({ email: 'known@example.com', name: 'Known', emailVerified: true })
					.returning()
			);
			await db
				.insert(s.memberships)
				.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });

			const result = await signInWithGoogle('known@example.com', { verified: false });

			expect(result.data).toBeNull();
			expect(await db.select().from(s.accounts)).toStrictEqual([]);
			expect(await db.select().from(s.sessions)).toStrictEqual([]);
		});

		it('leaves no usable session once membership is removed without deleting sessions', async () => {
			const workshop = await seedWorkshop();
			await seedInvite(db, {
				workshopId: workshop.id,
				email: 'gone@example.com',
				role: 'reviewer'
			});
			const result = await signInWithGoogle('gone@example.com');
			const token = result.data?.session.token ?? '';
			const user = one(await db.select().from(s.users));
			await db.delete(s.memberships);

			const found = await auth.api.getSession({ headers: await sessionHeaders(token) });

			expect(found).not.toBeNull();
			expect(await invites.hasAccess(user.id)).toBe(false);
			await invites.revokeSessions(user.id);
			expect(await auth.api.getSession({ headers: await sessionHeaders(token) })).toBeNull();
			expect(await db.select().from(s.sessions)).toStrictEqual([]);
		});

		it('refuses a second Google account for a user that already has one', async () => {
			const workshop = await seedWorkshop();
			await seedInvite(db, {
				workshopId: workshop.id,
				email: 'bound@example.com',
				role: 'reviewer'
			});
			await signInWithGoogle('bound@example.com', { sub: 'sub-a' });

			const result = await signInWithGoogle('bound@example.com', { sub: 'sub-b' });

			expect(result.data).toBeNull();
			expect(result.error).toBe('unable to link account');
			expect(await db.select().from(s.accounts)).toHaveLength(1);
			expect(await db.select().from(s.sessions)).toHaveLength(1);
		});

		it('binds a legacy user without an account once, then refuses a second sub', async () => {
			const workshop = await seedWorkshop();
			const user = one(
				await db
					.insert(s.users)
					.values({ email: 'legacy@example.com', name: 'Legacy', emailVerified: true })
					.returning()
			);
			await db
				.insert(s.memberships)
				.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });

			const first = await signInWithGoogle('legacy@example.com', { sub: 'sub-a' });
			const second = await signInWithGoogle('legacy@example.com', { sub: 'sub-b' });

			expect(first.error).toBeNull();
			expect(first.data?.user.id).toBe(user.id);
			expect(second.data).toBeNull();
			expect(second.error).toBe('unable to link account');
			expect(await db.select().from(s.accounts)).toHaveLength(1);
			expect(await db.select().from(s.sessions)).toHaveLength(1);
		});

		it('never syncs the stored email from Google and releases the sub on removal', async () => {
			const workshop = await seedWorkshop();
			await seedInvite(db, { workshopId: workshop.id, email: 'old@example.com', role: 'reviewer' });
			const first = await signInWithGoogle('old@example.com', { sub: 'sub-a' });
			const oldUser = one(await db.select().from(s.users));

			const changed = await signInWithGoogle('changed@example.com', { sub: 'sub-a' });

			expect(changed.error).toBeNull();
			expect(changed.data?.user.id).toBe(first.data?.user.id);
			expect(one(await db.select().from(s.users)).email).toBe('old@example.com');

			await invites.removeMember(workshop.id, oldUser.id);
			const refused = await signInWithGoogle('changed@example.com', { sub: 'sub-a' });
			expect(refused.data).toBeNull();

			await seedInvite(db, {
				workshopId: workshop.id,
				email: 'changed@example.com',
				role: 'reviewer'
			});
			const fresh = await signInWithGoogle('changed@example.com', { sub: 'sub-a' });

			expect(fresh.error).toBeNull();
			expect(fresh.data?.user.id).not.toBe(oldUser.id);
			const emails = (await db.select({ email: s.users.email }).from(s.users)).map((u) => u.email);
			expect(emails.toSorted()).toStrictEqual(['changed@example.com', 'old@example.com']);
		});

		it('accepts an invite to another workshop the next time an existing user signs in', async () => {
			const first = await seedWorkshop('First');
			const second = await seedWorkshop('Second');
			await seedInvite(db, { workshopId: first.id, email: 'grow@example.com', role: 'reviewer' });
			await signInWithGoogle('grow@example.com');

			await seedInvite(db, { workshopId: second.id, email: 'grow@example.com', role: 'approver' });
			await signInWithGoogle('grow@example.com');

			const rows = await db.select({ workshopId: s.memberships.workshopId }).from(s.memberships);
			expect(rows.map((row) => row.workshopId).toSorted()).toStrictEqual(
				[first.id, second.id].toSorted()
			);
			const secondInvite = one(
				await db.select().from(s.invites).where(eq(s.invites.workshopId, second.id))
			);
			expect(secondInvite.acceptedAt).toBeInstanceOf(Date);
		});
	});
}
