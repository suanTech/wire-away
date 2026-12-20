import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one, openTestDb } from '#lib/server/db/test-db.ts';
import { createInviteService, type InviteService } from './service.ts';
import { createInviteStore } from './store.ts';

async function constraintOf(promise: PromiseLike<unknown>) {
	try {
		await promise;
	} catch (error) {
		let current: unknown = error;
		while (current instanceof Error) {
			const constraint = (current as Error & { constraint?: string }).constraint;
			if (constraint) {
				return constraint;
			}
			current = current.cause;
		}
		throw error;
	}
	return null;
}

describe('invite service', () => {
	let db: Db;
	let invites: InviteService;
	let reset: () => Promise<void>;
	let close: () => Promise<void>;

	beforeAll(async () => {
		({ db, reset, close } = await openTestDb());
		invites = createInviteService(createInviteStore(db));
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

	const hasPending = (email: string) => invites.mayCreateUser({ email, emailVerified: true });

	async function seedUser(email: string, emailVerified = true) {
		return one(
			await db.insert(s.users).values({ email, name: 'Person', emailVerified }).returning()
		);
	}

	async function seedSessionAndAccount(userId: string, sub: string) {
		await db.insert(s.sessions).values({
			userId,
			token: `token-${sub}`,
			expiresAt: new Date(Date.now() + 60_000)
		});
		await db.insert(s.accounts).values({ userId, providerId: 'google', accountId: sub });
	}

	async function addMember(userId: string, workshopId: string) {
		await db.insert(s.memberships).values({ userId, workshopId, role: 'reviewer' });
	}

	it('stores invite emails lower-cased and trimmed', async () => {
		const workshop = await seedWorkshop();

		const invite = await invites.invite({
			workshopId: workshop.id,
			email: ' Someone@Example.COM ',
			role: 'reviewer'
		});

		expect(invite).toMatchObject({ email: 'someone@example.com', acceptedAt: null });
	});

	it('refuses a second invite for the same email in the same workshop', async () => {
		const workshop = await seedWorkshop();
		await invites.invite({ workshopId: workshop.id, email: 'a@example.com', role: 'reviewer' });

		await expect(
			invites.invite({ workshopId: workshop.id, email: 'A@example.com', role: 'approver' })
		).rejects.toThrow('a@example.com already has a pending invite to this workshop');
	});

	it('invites a removed member again once their old invite was accepted', async () => {
		const workshop = await seedWorkshop();
		await invites.invite({
			workshopId: workshop.id,
			email: 'back@example.com',
			role: 'reviewer'
		});
		const user = await seedUser('back@example.com');
		await invites.acceptOnSignIn(user.id);
		await db.delete(s.memberships);

		const again = await invites.invite({
			workshopId: workshop.id,
			email: 'back@example.com',
			role: 'approver'
		});

		expect(again).toMatchObject({ email: 'back@example.com', role: 'approver', acceptedAt: null });
		expect(await db.select().from(s.invites)).toHaveLength(2);
	});

	it('refuses to invite someone who is already a member of the workshop', async () => {
		const workshop = await seedWorkshop();
		const user = await seedUser('member@example.com');
		await db
			.insert(s.memberships)
			.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });

		await expect(
			invites.invite({ workshopId: workshop.id, email: 'member@EXAMPLE.com', role: 'approver' })
		).rejects.toThrow('member@example.com is already a member of this workshop');
		expect(await db.select().from(s.invites)).toStrictEqual([]);
	});

	it('still allows two pending invites for one email in different workshops', async () => {
		const first = await seedWorkshop('First');
		const second = await seedWorkshop('Second');
		await invites.invite({ workshopId: first.id, email: 'two@example.com', role: 'reviewer' });

		await invites.invite({ workshopId: second.id, email: 'two@example.com', role: 'reviewer' });

		expect(await db.select().from(s.invites)).toHaveLength(2);
	});

	it('enforces one pending invite per workshop and email in the database', async () => {
		const workshop = await seedWorkshop();
		const row = { workshopId: workshop.id, email: 'dup@example.com', role: 'reviewer' as const };
		await db.insert(s.invites).values(row);

		expect(await constraintOf(db.insert(s.invites).values(row))).toBe(
			'invites_workshop_id_email_pending_key'
		);
		expect(
			await constraintOf(db.insert(s.invites).values({ ...row, acceptedAt: new Date() }))
		).toBeNull();
	});

	it('rejects a mixed-case email written straight to the table', async () => {
		const workshop = await seedWorkshop();

		expect(
			await constraintOf(
				db.insert(s.invites).values({ workshopId: workshop.id, email: 'A@x.com', role: 'reviewer' })
			)
		).toBe('invites_email_lowercase');
	});

	it('finds pending invites case-insensitively and ignores accepted ones', async () => {
		const workshop = await seedWorkshop();
		await invites.invite({ workshopId: workshop.id, email: 'p@example.com', role: 'reviewer' });

		expect(await hasPending('P@Example.com')).toBe(true);
		expect(await hasPending('other@example.com')).toBe(false);

		const user = await seedUser('p@example.com');
		expect(await invites.acceptOnSignIn(user.id)).toBe(1);
		expect(await hasPending('p@example.com')).toBe(false);
		expect(await invites.acceptOnSignIn(user.id)).toBe(0);
	});

	it('keeps an existing membership when a member has another pending invite to the same workshop', async () => {
		const workshop = await seedWorkshop();
		const user = await seedUser('member@example.com');
		await db
			.insert(s.memberships)
			.values({ userId: user.id, workshopId: workshop.id, role: 'approver' });
		const invite = one(
			await db
				.insert(s.invites)
				.values({ workshopId: workshop.id, email: 'member@example.com', role: 'reviewer' })
				.returning()
		);

		expect(await invites.acceptOnSignIn(user.id)).toBe(1);

		expect(await db.select({ role: s.memberships.role }).from(s.memberships)).toStrictEqual([
			{ role: 'approver' }
		]);
		const accepted = one(await db.select().from(s.invites));
		expect(accepted.id).toBe(invite.id);
		expect(accepted.acceptedAt).toBeInstanceOf(Date);
	});

	it('gives an unverified user no memberships from pending invites', async () => {
		const workshop = await seedWorkshop();
		await invites.invite({ workshopId: workshop.id, email: 'u@example.com', role: 'reviewer' });
		const user = await seedUser('u@example.com', false);

		expect(await invites.acceptOnSignIn(user.id)).toBe(0);

		expect(await db.select().from(s.memberships)).toStrictEqual([]);
		expect(await hasPending('u@example.com')).toBe(true);
	});

	it('gives a verified user the memberships from pending invites', async () => {
		const workshop = await seedWorkshop();
		await invites.invite({ workshopId: workshop.id, email: 'v@example.com', role: 'approver' });
		const user = await seedUser('v@example.com');

		expect(await invites.acceptOnSignIn(user.id)).toBe(1);

		expect(
			await db
				.select({ userId: s.memberships.userId, role: s.memberships.role })
				.from(s.memberships)
		).toStrictEqual([{ userId: user.id, role: 'approver' }]);
	});

	describe('mayCreateUser', () => {
		it('allows a verified email with a pending invite', async () => {
			const workshop = await seedWorkshop();
			await invites.invite({ workshopId: workshop.id, email: 'new@example.com', role: 'reviewer' });

			expect(await invites.mayCreateUser({ email: 'NEW@example.com', emailVerified: true })).toBe(
				true
			);
		});

		it('refuses an unverified email even with a pending invite', async () => {
			const workshop = await seedWorkshop();
			await invites.invite({ workshopId: workshop.id, email: 'new@example.com', role: 'reviewer' });

			expect(await invites.mayCreateUser({ email: 'new@example.com', emailVerified: false })).toBe(
				false
			);
		});
	});

	describe('hasAccess', () => {
		it('allows a verified member', async () => {
			const workshop = await seedWorkshop();
			const user = await seedUser('m@example.com');
			await db
				.insert(s.memberships)
				.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });

			expect(await invites.hasAccess(user.id)).toBe(true);
		});

		it('allows a verified user with a pending invite matched case-insensitively', async () => {
			const workshop = await seedWorkshop();
			await invites.invite({ workshopId: workshop.id, email: 'p@example.com', role: 'reviewer' });
			const user = await seedUser('p@example.com');

			expect(await invites.hasAccess(user.id)).toBe(true);
		});

		it('refuses a user with no memberships and no pending invites', async () => {
			const workshop = await seedWorkshop();
			await invites.invite({
				workshopId: workshop.id,
				email: 'gone@example.com',
				role: 'reviewer'
			});
			const user = await seedUser('gone@example.com');
			await invites.acceptOnSignIn(user.id);
			await db.delete(s.memberships);

			expect(await invites.hasAccess(user.id)).toBe(false);
		});

		it('refuses an unverified member', async () => {
			const workshop = await seedWorkshop();
			const user = await seedUser('m@example.com', false);
			await db
				.insert(s.memberships)
				.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });

			expect(await invites.hasAccess(user.id)).toBe(false);
		});

		it('refuses an unknown user id', async () => {
			expect(await invites.hasAccess('00000000-0000-4000-8000-000000000000')).toBe(false);
		});
	});

	describe('removeMember', () => {
		it('deletes sessions and accounts when the last membership goes', async () => {
			const workshop = await seedWorkshop();
			const user = await seedUser('last@example.com');
			await addMember(user.id, workshop.id);
			await seedSessionAndAccount(user.id, 'sub-last');

			const result = await invites.removeMember(workshop.id, user.id);

			expect(result).toStrictEqual({ removed: true, released: true });
			expect(await db.select().from(s.memberships)).toStrictEqual([]);
			expect(await db.select().from(s.sessions)).toStrictEqual([]);
			expect(await db.select().from(s.accounts)).toStrictEqual([]);
			expect(await db.select().from(s.users)).toHaveLength(1);
		});

		it('keeps sessions and accounts while another membership remains', async () => {
			const first = await seedWorkshop('First');
			const second = await seedWorkshop('Second');
			const user = await seedUser('two@example.com');
			await addMember(user.id, first.id);
			await addMember(user.id, second.id);
			await seedSessionAndAccount(user.id, 'sub-two');

			const result = await invites.removeMember(first.id, user.id);

			expect(result).toStrictEqual({ removed: true, released: false });
			expect(await db.select().from(s.memberships)).toHaveLength(1);
			expect(await db.select().from(s.sessions)).toHaveLength(1);
			expect(await db.select().from(s.accounts)).toHaveLength(1);
		});

		it("never touches another user's sessions and accounts", async () => {
			const workshop = await seedWorkshop();
			const gone = await seedUser('gone@example.com');
			const stays = await seedUser('stays@example.com');
			await addMember(gone.id, workshop.id);
			await addMember(stays.id, workshop.id);
			await seedSessionAndAccount(gone.id, 'sub-gone');
			await seedSessionAndAccount(stays.id, 'sub-stays');

			await invites.removeMember(workshop.id, gone.id);

			expect((await db.select().from(s.sessions)).map((row) => row.userId)).toStrictEqual([
				stays.id
			]);
			expect((await db.select().from(s.accounts)).map((row) => row.userId)).toStrictEqual([
				stays.id
			]);
		});

		it('reports nothing removed and keeps sessions for a user who is not a member', async () => {
			const workshop = await seedWorkshop();
			const user = await seedUser('outsider@example.com');
			await seedSessionAndAccount(user.id, 'sub-out');

			const result = await invites.removeMember(workshop.id, user.id);

			expect(result).toStrictEqual({ removed: false, released: false });
			expect(await db.select().from(s.sessions)).toHaveLength(1);
			expect(await db.select().from(s.accounts)).toHaveLength(1);
		});

		it('removes by email, ignoring case', async () => {
			const workshop = await seedWorkshop();
			const user = await seedUser('mail@example.com');
			await addMember(user.id, workshop.id);

			const result = await invites.removeMemberByEmail(workshop.id, ' Mail@Example.com ');

			expect(result.removed).toBe(true);
		});

		it('refuses an unknown email and a non-member', async () => {
			const workshop = await seedWorkshop();
			await seedUser('known@example.com');

			await expect(invites.removeMemberByEmail(workshop.id, 'nobody@example.com')).rejects.toThrow(
				'nobody@example.com has no user'
			);
			await expect(invites.removeMemberByEmail(workshop.id, 'known@example.com')).rejects.toThrow(
				'known@example.com is not a member of this workshop'
			);
		});
	});

	describe('settleSession', () => {
		it('deletes the sessions of a user without access', async () => {
			const user = await seedUser('settle@example.com');
			await seedSessionAndAccount(user.id, 'sub-settle');

			await invites.settleSession(user.id);

			expect(await db.select().from(s.sessions)).toStrictEqual([]);
			expect(await db.select().from(s.accounts)).toHaveLength(1);
		});

		it('keeps the sessions of a user with access', async () => {
			const workshop = await seedWorkshop();
			const user = await seedUser('keep@example.com');
			await addMember(user.id, workshop.id);
			await seedSessionAndAccount(user.id, 'sub-keep');

			await invites.settleSession(user.id);

			expect(await db.select().from(s.sessions)).toHaveLength(1);
		});
	});

	describe('revokeSessions', () => {
		it("deletes only that user's sessions", async () => {
			const first = await seedUser('one@example.com');
			const second = await seedUser('two@example.com');
			await seedSessionAndAccount(first.id, 'sub-one');
			await seedSessionAndAccount(second.id, 'sub-two');

			await invites.revokeSessions(first.id);

			expect((await db.select().from(s.sessions)).map((row) => row.userId)).toStrictEqual([
				second.id
			]);
			expect(await db.select().from(s.accounts)).toHaveLength(2);
		});
	});

	describe('mayBindAccount', () => {
		it('allows an accessible user with no account', async () => {
			const workshop = await seedWorkshop();
			const user = await seedUser('bind@example.com');
			await addMember(user.id, workshop.id);

			expect(await invites.mayBindAccount(user.id)).toBe(true);
		});

		it('refuses a user who already has an account', async () => {
			const workshop = await seedWorkshop();
			const user = await seedUser('bound@example.com');
			await addMember(user.id, workshop.id);
			await seedSessionAndAccount(user.id, 'sub-bound');

			expect(await invites.mayBindAccount(user.id)).toBe(false);
		});

		it('refuses a user without access', async () => {
			const user = await seedUser('noaccess@example.com');

			expect(await invites.mayBindAccount(user.id)).toBe(false);
		});
	});
});
