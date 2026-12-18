import { eq } from 'drizzle-orm';
import { handleOAuthUserInfo } from 'better-auth/oauth2';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one, openTestDb } from '#lib/server/db/test-db.ts';
import { createInviteService, type InviteService } from '#lib/server/invites/service.ts';
import { createInviteStore } from '#lib/server/invites/store.ts';
import { createAuth, type Auth } from './auth';

type Context = Parameters<typeof handleOAuthUserInfo>[0];

describe('invite-only Google sign-in', () => {
	let db: Db;
	let auth: Auth;
	let invites: InviteService;
	let reset: () => Promise<void>;
	let close: () => Promise<void>;

	beforeAll(async () => {
		({ db, reset, close } = await openTestDb());
		invites = createInviteService(createInviteStore(db));
		auth = createAuth(
			db,
			{
				secret: 'test-secret-that-is-at-least-32-characters',
				baseURL: 'http://localhost:5173',
				googleClientId: 'test-client-id',
				googleClientSecret: 'test-client-secret'
			},
			invites
		);
	});

	afterEach(async () => {
		await reset();
	});

	afterAll(async () => {
		await close();
	});

	async function signInWithGoogle(
		email: string,
		options: { sub?: string; verified?: boolean } = {}
	) {
		const context = await auth.$context;
		const sub = options.sub ?? `google-${email.toLowerCase()}`;
		return handleOAuthUserInfo({ context } as unknown as Context, {
			userInfo: {
				id: sub,
				email,
				name: 'Test Person',
				emailVerified: options.verified ?? true,
				image: null
			},
			account: { providerId: 'google', accountId: sub }
		});
	}

	async function seedWorkshop(name = 'Acme Panels') {
		return one(await db.insert(s.workshops).values({ name }).returning());
	}

	it('rejects an uninvited Google account without creating a user', async () => {
		const workshop = await seedWorkshop();
		await invites.invite({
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
		await invites.invite({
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
		const invite = await invites.invite({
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
		await invites.invite({ workshopId: first.id, email: 'both@example.com', role: 'reviewer' });
		await invites.invite({ workshopId: second.id, email: 'both@example.com', role: 'approver' });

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
		await invites.invite({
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
		const invite = await invites.invite({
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

	it('refuses a session to a removed user with no memberships or pending invites', async () => {
		const workshop = await seedWorkshop();
		await invites.invite({
			workshopId: workshop.id,
			email: 'removed@example.com',
			role: 'reviewer'
		});
		const first = await signInWithGoogle('removed@example.com');
		expect(first.error).toBeNull();
		await db.delete(s.memberships);
		await db.delete(s.sessions);

		const again = await signInWithGoogle('removed@example.com');

		expect(again.error).toBe('unable to create session');
		expect(again.data).toBeNull();
		expect(await db.select().from(s.sessions)).toStrictEqual([]);
		expect(await db.select().from(s.users)).toHaveLength(1);
	});

	it('lets a removed user back in after a new invite', async () => {
		const workshop = await seedWorkshop();
		await invites.invite({
			workshopId: workshop.id,
			email: 'back@example.com',
			role: 'reviewer'
		});
		await signInWithGoogle('back@example.com');
		await db.delete(s.memberships);
		await invites.invite({
			workshopId: workshop.id,
			email: 'back@example.com',
			role: 'approver'
		});

		const again = await signInWithGoogle('back@example.com');

		expect(again.error).toBeNull();
		expect(await db.select({ role: s.memberships.role }).from(s.memberships)).toStrictEqual([
			{ role: 'approver' }
		]);
	});

	it('accepts an invite to another workshop the next time an existing user signs in', async () => {
		const first = await seedWorkshop('First');
		const second = await seedWorkshop('Second');
		await invites.invite({ workshopId: first.id, email: 'grow@example.com', role: 'reviewer' });
		await signInWithGoogle('grow@example.com');

		await invites.invite({ workshopId: second.id, email: 'grow@example.com', role: 'approver' });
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
