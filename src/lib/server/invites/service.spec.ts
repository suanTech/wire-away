import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	expectTypeOf,
	it
} from 'vitest';
import type { Actor } from '#lib/server/auth/actor.ts';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one, openTestDb } from '#lib/server/db/test-db.ts';
import { seedInvite } from '#lib/server/db/test-seed.ts';
import { MailError } from '#lib/server/mail/port.ts';
import { createResendMailer } from '#lib/server/mail/resend.ts';
import { createInviteService, type InviteService, type MemberError } from './service.ts';
import { createInviteStore } from './store.ts';
import { testDeps } from './test-deps.ts';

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
	let t: ReturnType<typeof testDeps>;
	let reset: () => Promise<void>;
	let close: () => Promise<void>;

	beforeAll(async () => {
		({ db, reset, close } = await openTestDb());
	});

	beforeEach(() => {
		t = testDeps();
		invites = createInviteService(createInviteStore(db), t.deps);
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
		await seedInvite(db, { workshopId: workshop.id, email: 'p@example.com', role: 'reviewer' });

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
		await seedInvite(db, { workshopId: workshop.id, email: 'u@example.com', role: 'reviewer' });
		const user = await seedUser('u@example.com', false);

		expect(await invites.acceptOnSignIn(user.id)).toBe(0);

		expect(await db.select().from(s.memberships)).toStrictEqual([]);
		expect(await hasPending('u@example.com')).toBe(true);
	});

	it('gives a verified user the memberships from pending invites', async () => {
		const workshop = await seedWorkshop();
		await seedInvite(db, { workshopId: workshop.id, email: 'v@example.com', role: 'approver' });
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
			await seedInvite(db, { workshopId: workshop.id, email: 'new@example.com', role: 'reviewer' });

			expect(await invites.mayCreateUser({ email: 'NEW@example.com', emailVerified: true })).toBe(
				true
			);
		});

		it('refuses an unverified email even with a pending invite', async () => {
			const workshop = await seedWorkshop();
			await seedInvite(db, { workshopId: workshop.id, email: 'new@example.com', role: 'reviewer' });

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
			await seedInvite(db, { workshopId: workshop.id, email: 'p@example.com', role: 'reviewer' });
			const user = await seedUser('p@example.com');

			expect(await invites.hasAccess(user.id)).toBe(true);
		});

		it('refuses a user with no memberships and no pending invites', async () => {
			const workshop = await seedWorkshop();
			await seedInvite(db, {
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

	describe('member management', () => {
		async function seedMember(
			email: string,
			workshopId: string,
			role: 'reviewer' | 'approver',
			name = 'Person'
		) {
			const user = one(
				await db.insert(s.users).values({ email, name, emailVerified: true }).returning()
			);
			await db.insert(s.memberships).values({ userId: user.id, workshopId, role });
			return { user, actor: { userId: user.id } as Actor };
		}

		const pendingEmails = async () =>
			(await db.select().from(s.invites)).map((invite) => invite.email).sort();

		describe('invite', () => {
			it('lets an approver invite: one row, one email, naming the inviter and the workshop', async () => {
				const workshop = await seedWorkshop('Acme Panels');
				const boss = await seedMember('boss@example.com', workshop.id, 'approver', 'Ada Boss');

				const result = await invites.invite(boss.actor, {
					email: 'new@example.com',
					role: 'reviewer'
				});

				expect(result).toMatchObject({
					created: true,
					email: 'sent',
					invite: { email: 'new@example.com', role: 'reviewer', workshopId: workshop.id }
				});
				expect(await db.select().from(s.invites)).toHaveLength(1);
				expect(t.sent).toHaveLength(1);
				expect(t.sent[0]?.subject).toBe('Ada Boss invited you to Acme Panels on Wire Away');
			});

			it('refuses a reviewer without writing a row or sending mail', async () => {
				const workshop = await seedWorkshop();
				const reviewer = await seedMember('rev@example.com', workshop.id, 'reviewer');

				await expect(
					invites.invite(reviewer.actor, { email: 'new@example.com', role: 'reviewer' })
				).rejects.toMatchObject({ code: 'forbidden' });

				expect(await db.select().from(s.invites)).toStrictEqual([]);
				expect(t.send).not.toHaveBeenCalled();
			});

			it('mails exactly one message to the stored lower-cased address', async () => {
				const workshop = await seedWorkshop();
				const boss = await seedMember('boss@example.com', workshop.id, 'approver');

				await invites.invite(boss.actor, { email: ' Mixed@Example.com ', role: 'reviewer' });

				expect(t.send).toHaveBeenCalledTimes(1);
				expect(t.sent[0]?.to).toBe('mixed@example.com');
			});

			it('puts the invite in the actor workshop and takes no workshop id', async () => {
				const mine = await seedWorkshop('Mine');
				const other = await seedWorkshop('Other');
				const boss = await seedMember('boss@example.com', mine.id, 'approver');
				await seedMember('theirs@example.com', other.id, 'approver');

				const result = await invites.invite(boss.actor, {
					email: 'new@example.com',
					role: 'reviewer'
				});

				expect(result.invite.workshopId).toBe(mine.id);
				expectTypeOf<Parameters<InviteService['invite']>[1]>().not.toHaveProperty('workshopId');
			});

			it('gives many_workshops to someone in two workshops', async () => {
				const first = await seedWorkshop('First');
				const second = await seedWorkshop('Second');
				const boss = await seedMember('boss@example.com', first.id, 'approver');
				await db
					.insert(s.memberships)
					.values({ userId: boss.user.id, workshopId: second.id, role: 'approver' });

				await expect(
					invites.invite(boss.actor, { email: 'new@example.com', role: 'reviewer' })
				).rejects.toMatchObject({ code: 'many_workshops' });
				await expect(invites.currentWorkshop(boss.actor)).rejects.toMatchObject({
					code: 'many_workshops'
				});
				await expect(invites.membersOf(boss.actor)).rejects.toMatchObject({
					code: 'many_workshops'
				});
				expect(await db.select().from(s.invites)).toStrictEqual([]);
				expect(t.send).not.toHaveBeenCalled();
			});

			it('gives no_workshop to someone with no membership', async () => {
				const loner = one(
					await db
						.insert(s.users)
						.values({ email: 'loner@example.com', name: 'Loner', emailVerified: true })
						.returning()
				);
				const actor = { userId: loner.id } as Actor;

				await expect(invites.currentWorkshop(actor)).rejects.toMatchObject({
					code: 'no_workshop'
				});
				await expect(
					invites.invite(actor, { email: 'new@example.com', role: 'reviewer' })
				).rejects.toMatchObject({ code: 'no_workshop' });
			});

			it('refuses an email that is a member of or has a pending invite to another workshop', async () => {
				const mine = await seedWorkshop('Mine');
				const other = await seedWorkshop('Other');
				const boss = await seedMember('boss@example.com', mine.id, 'approver');
				await seedMember('away@example.com', other.id, 'reviewer');
				await seedInvite(db, {
					workshopId: other.id,
					email: 'pending@example.com',
					role: 'reviewer'
				});

				await expect(
					invites.invite(boss.actor, { email: 'Away@example.com', role: 'reviewer' })
				).rejects.toMatchObject({ code: 'conflict' });
				await expect(
					invites.invite(boss.actor, { email: 'pending@example.com', role: 'reviewer' })
				).rejects.toMatchObject({ code: 'conflict' });

				expect(await pendingEmails()).toStrictEqual(['pending@example.com']);
				expect(t.send).not.toHaveBeenCalled();
			});

			it('gives the same generic refusal whether the address is elsewhere or nowhere in particular', async () => {
				const mine = await seedWorkshop('Mine');
				const other = await seedWorkshop('Secret Workshop');
				const boss = await seedMember('boss@example.com', mine.id, 'approver');
				await seedMember('away@example.com', other.id, 'reviewer');
				await seedInvite(db, {
					workshopId: other.id,
					email: 'pending@example.com',
					role: 'reviewer'
				});
				const refusal = async (email: string) => {
					const failure = await invites
						.invite(boss.actor, { email, role: 'reviewer' })
						.catch((error: unknown) => error);
					return (failure as MemberError).message;
				};

				const member = await refusal('away@example.com');
				const pending = await refusal('pending@example.com');

				expect(member).toBe("This address can't be invited. Ask them to contact support.");
				expect(pending).toBe(member);
				expect(`${member}${pending}`).not.toMatch(/away@|pending@|Secret|another workshop/);
			});

			it('refuses someone who is already a member of the workshop', async () => {
				const workshop = await seedWorkshop();
				const boss = await seedMember('boss@example.com', workshop.id, 'approver');
				await seedMember('mate@example.com', workshop.id, 'reviewer');

				await expect(
					invites.invite(boss.actor, { email: 'mate@example.com', role: 'approver' })
				).rejects.toMatchObject({ code: 'conflict' });
				expect(await db.select().from(s.invites)).toStrictEqual([]);
			});

			it('keeps the invite and reports failed when the send fails, then reuses the row on resubmit', async () => {
				const workshop = await seedWorkshop();
				const boss = await seedMember('boss@example.com', workshop.id, 'approver');
				t.send.mockRejectedValueOnce(new Error('smtp down'));

				const first = await invites.invite(boss.actor, {
					email: 'new@example.com',
					role: 'reviewer'
				});
				const again = await invites.invite(boss.actor, {
					email: 'new@example.com',
					role: 'reviewer'
				});

				expect(first).toMatchObject({ created: true, email: 'failed' });
				expect(again).toMatchObject({ created: false, email: 'sent' });
				expect(again.invite.id).toBe(first.invite.id);
				expect(await db.select().from(s.invites)).toHaveLength(1);
				expect(t.send).toHaveBeenCalledTimes(2);
			});

			it('refuses to resubmit a pending email with a different role', async () => {
				const workshop = await seedWorkshop();
				const boss = await seedMember('boss@example.com', workshop.id, 'approver');
				await invites.invite(boss.actor, { email: 'new@example.com', role: 'reviewer' });

				await expect(
					invites.invite(boss.actor, { email: 'new@example.com', role: 'approver' })
				).rejects.toThrow('new@example.com was already invited as reviewer');
				expect(await db.select().from(s.invites)).toHaveLength(1);
			});

			it('logs only the event, ids and error name when a send fails', async () => {
				const workshop = await seedWorkshop();
				const boss = await seedMember('boss@example.com', workshop.id, 'approver');
				const failure = new MailError('rate_limit_exceeded');
				failure.message = 'could not reach leaky@example.com with key re_secret';
				t.send.mockRejectedValueOnce(failure);

				const result = await invites.invite(boss.actor, {
					email: 'leaky@example.com',
					role: 'reviewer'
				});

				expect(t.log).toHaveBeenCalledTimes(1);
				expect(t.log).toHaveBeenCalledWith({
					event: 'invite_email_failed',
					inviteId: result.invite.id,
					workshopId: workshop.id,
					errorName: 'rate_limit_exceeded'
				});
				expect(JSON.stringify(t.log.mock.calls)).not.toMatch(/leaky@|re_secret|Wire Away/);
			});

			it.each([
				[
					'an error returned by the API',
					() => Promise.resolve({ data: null, error: { name: 'validation_error' } })
				],
				['a rejected request', () => Promise.reject(new Error('socket hang up'))]
			])('reports failed for %s from the Resend adapter', async (_label, respond) => {
				const workshop = await seedWorkshop();
				const boss = await seedMember('boss@example.com', workshop.id, 'approver');
				const mailer = createResendMailer({
					apiKey: 'key',
					from: 'a@example.com',
					client: { emails: { send: respond } }
				});
				const service = createInviteService(createInviteStore(db), { ...t.deps, mailer });

				const result = await service.invite(boss.actor, {
					email: 'new@example.com',
					role: 'reviewer'
				});

				expect(result.email).toBe('failed');
				expect(t.log).toHaveBeenCalledTimes(1);
				expect(await db.select().from(s.invites)).toHaveLength(1);
			});
		});

		describe('membersOf', () => {
			it('returns only the actor workshop and its members', async () => {
				const mine = await seedWorkshop('Mine');
				const other = await seedWorkshop('Other');
				const boss = await seedMember('boss@example.com', mine.id, 'approver', 'Boss');
				await seedMember('mate@example.com', mine.id, 'reviewer', 'Mate');
				await seedMember('theirs@example.com', other.id, 'approver', 'Theirs');
				await seedInvite(db, { workshopId: other.id, email: 'x@example.com', role: 'reviewer' });

				const result = await invites.membersOf(boss.actor);

				expect(result.workshop).toStrictEqual({ id: mine.id, name: 'Mine' });
				expect(result.members.map((member) => member.email).sort()).toStrictEqual([
					'boss@example.com',
					'mate@example.com'
				]);
				expect(result.pending).toStrictEqual([]);
			});

			it('shows pending invites to approvers only', async () => {
				const workshop = await seedWorkshop();
				const boss = await seedMember('boss@example.com', workshop.id, 'approver');
				const reviewer = await seedMember('rev@example.com', workshop.id, 'reviewer');
				await seedInvite(db, {
					workshopId: workshop.id,
					email: 'waiting@example.com',
					role: 'reviewer'
				});

				const asApprover = await invites.membersOf(boss.actor);
				const asReviewer = await invites.membersOf(reviewer.actor);

				expect(asApprover.pending.map((invite) => invite.email)).toStrictEqual([
					'waiting@example.com'
				]);
				expect(asReviewer.pending).toStrictEqual([]);
				expect(asReviewer.role).toBe('reviewer');
			});
		});

		describe('bootstrapApprover', () => {
			it('creates the workshop for an unknown name and reuses it ignoring case and padding', async () => {
				await invites.bootstrapApprover({ workshop: ' New Shop ', email: 'a@example.com' });
				await invites.bootstrapApprover({ workshop: 'new shop', email: 'b@example.com' });

				const names = (await db.select().from(s.workshops)).map((workshop) => workshop.name);
				expect(names).toStrictEqual(['New Shop']);
			});

			it('refuses a workshop id that does not exist and creates nothing', async () => {
				await expect(
					invites.bootstrapApprover({
						workshop: '00000000-0000-4000-8000-000000000000',
						email: 'a@example.com'
					})
				).rejects.toThrow('No workshop has id 00000000-0000-4000-8000-000000000000.');

				expect(await db.select().from(s.workshops)).toStrictEqual([]);
				expect(t.send).not.toHaveBeenCalled();
			});

			it('rolls back the new workshop when the bootstrap is refused', async () => {
				const other = await seedWorkshop('Other');
				await seedMember('away@example.com', other.id, 'reviewer');

				await expect(
					invites.bootstrapApprover({ workshop: 'Brand New', email: 'away@example.com' })
				).rejects.toMatchObject({ code: 'conflict' });

				const names = (await db.select().from(s.workshops)).map((workshop) => workshop.name);
				expect(names).toStrictEqual(['Other']);
			});

			it('invites the first approver and mails them once', async () => {
				const workshop = await seedWorkshop('Acme Panels');

				const result = await invites.bootstrapApprover({
					workshop: workshop.id,
					email: ' First@Example.com '
				});

				expect(result).toMatchObject({
					email: 'sent',
					invite: { email: 'first@example.com', role: 'approver' }
				});
				expect(t.sent.map((mail) => mail.to)).toStrictEqual(['first@example.com']);
				expect(t.sent[0]?.subject).toBe("You've been invited to Acme Panels on Wire Away");
			});

			it('refuses when the workshop already has an approver member', async () => {
				const workshop = await seedWorkshop();
				await seedMember('boss@example.com', workshop.id, 'approver');

				await expect(
					invites.bootstrapApprover({ workshop: workshop.id, email: 'second@example.com' })
				).rejects.toMatchObject({ code: 'conflict' });

				expect(await db.select().from(s.invites)).toStrictEqual([]);
				expect(t.send).not.toHaveBeenCalled();
			});

			it('refuses when an approver invite was accepted, even if that user has no membership now', async () => {
				const workshop = await seedWorkshop();
				await seedInvite(db, {
					workshopId: workshop.id,
					email: 'gone@example.com',
					role: 'approver'
				});
				const gone = await seedUser('gone@example.com');
				await invites.acceptOnSignIn(gone.id);
				await db.delete(s.memberships);

				await expect(
					invites.bootstrapApprover({ workshop: workshop.id, email: 'second@example.com' })
				).rejects.toMatchObject({ code: 'conflict' });

				expect(await db.select().from(s.invites)).toHaveLength(1);
				expect(t.send).not.toHaveBeenCalled();
			});

			it('replaces a pending approver invite and keeps reviewer invites', async () => {
				const workshop = await seedWorkshop();
				await seedInvite(db, { workshopId: workshop.id, email: 'typo@x.com', role: 'approver' });
				await seedInvite(db, {
					workshopId: workshop.id,
					email: 'rev@example.com',
					role: 'reviewer'
				});

				await invites.bootstrapApprover({ workshop: workshop.id, email: 'right@x.com' });

				expect(await pendingEmails()).toStrictEqual(['rev@example.com', 'right@x.com']);
				expect(t.sent.map((mail) => mail.to)).toStrictEqual(['right@x.com']);
			});

			it('refuses an email that belongs to another workshop', async () => {
				const mine = await seedWorkshop('Mine');
				const other = await seedWorkshop('Other');
				await seedMember('away@example.com', other.id, 'reviewer');
				await seedInvite(db, {
					workshopId: other.id,
					email: 'pending@example.com',
					role: 'reviewer'
				});

				await expect(
					invites.bootstrapApprover({ workshop: mine.id, email: 'away@example.com' })
				).rejects.toMatchObject({ code: 'conflict' });
				await expect(
					invites.bootstrapApprover({ workshop: mine.id, email: 'pending@example.com' })
				).rejects.toMatchObject({ code: 'conflict' });

				expect(await pendingEmails()).toStrictEqual(['pending@example.com']);
				expect(t.send).not.toHaveBeenCalled();
			});

			it('keeps the invite and reports failed when the send fails', async () => {
				const workshop = await seedWorkshop();
				t.send.mockRejectedValueOnce(new Error('down'));

				const result = await invites.bootstrapApprover({
					workshop: workshop.id,
					email: 'first@example.com'
				});

				expect(result.email).toBe('failed');
				expect(await pendingEmails()).toStrictEqual(['first@example.com']);
			});
		});
	});
});
