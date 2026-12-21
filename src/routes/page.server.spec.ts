import { isActionFailure, isRedirect } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one, openTestDb } from '#lib/server/db/test-db.ts';
import { createInviteService, type InviteService } from '#lib/server/invites/service.ts';
import { createInviteStore } from '#lib/server/invites/store.ts';
import { testDeps } from '#lib/server/invites/test-deps.ts';
import { actions } from './+page.server';

const auth = vi.hoisted(() => ({
	api: { signOut: vi.fn(() => Promise.resolve({ success: true })) }
}));
const holder = vi.hoisted(() => {
	const service: unknown = undefined;
	return { service };
});

vi.mock('#lib/server/auth/index.ts', () => ({ getAuth: () => auth, signInPath: '/sign-in' }));
vi.mock('#lib/server/invites/index.ts', () => ({ getInvites: () => holder.service }));

type SignOutEvent = Parameters<typeof actions.signOut>[0];
type InviteEvent = Parameters<typeof actions.invite>[0];

describe('signOut action', () => {
	it('ends the Better Auth session with the request headers and goes to sign-in', async () => {
		const request = new Request('http://localhost:5173/?/signOut', {
			method: 'POST',
			headers: { cookie: 'better-auth.session_token=abc' }
		});
		let error: unknown = null;

		try {
			await actions.signOut({ request } as SignOutEvent);
		} catch (caught) {
			error = caught;
		}

		expect(auth.api.signOut).toHaveBeenCalledWith({ headers: request.headers });
		expect(isRedirect(error)).toBe(true);
		expect(error).toMatchObject({ status: 303, location: '/sign-in' });
	});
});

describe('invite action', () => {
	let db: Db;
	let service: InviteService;
	let t: ReturnType<typeof testDeps>;
	let reset: () => Promise<void>;
	let close: () => Promise<void>;

	beforeAll(async () => {
		({ db, reset, close } = await openTestDb());
	});

	beforeEach(() => {
		t = testDeps();
		service = createInviteService(createInviteStore(db), t.deps);
		holder.service = service;
	});

	afterEach(async () => {
		await reset();
	});

	afterAll(async () => {
		await close();
	});

	async function seedMember(email: string, role: 'reviewer' | 'approver', workshopId?: string) {
		const workshop = workshopId
			? { id: workshopId }
			: one(await db.insert(s.workshops).values({ name: 'Acme' }).returning());
		const user = one(
			await db.insert(s.users).values({ email, name: 'Person', emailVerified: true }).returning()
		);
		await db.insert(s.memberships).values({ userId: user.id, workshopId: workshop.id, role });
		return { user, workshopId: workshop.id };
	}

	function post(userId: string | null, fields: Record<string, string>) {
		const request = new Request('http://localhost:5173/?sheet=members&/invite', {
			method: 'POST',
			body: new URLSearchParams(fields)
		});
		const locals = { user: userId === null ? null : { id: userId }, session: null };
		return { request, locals } as unknown as InviteEvent;
	}

	async function outcome(event: InviteEvent) {
		try {
			return await actions.invite(event);
		} catch (error) {
			return error;
		}
	}

	it('invites for an approver and reports the email as sent', async () => {
		const boss = await seedMember('boss@example.com', 'approver');

		const result = await outcome(
			post(boss.user.id, { email: 'New@Example.com', role: 'reviewer' })
		);

		expect(result).toStrictEqual({ email: 'sent', created: true, address: 'new@example.com' });
		expect(t.sent.map((mail) => mail.to)).toStrictEqual(['new@example.com']);
	});

	it('returns the values to retry with when the email failed to send', async () => {
		const boss = await seedMember('boss@example.com', 'approver');
		t.send.mockRejectedValueOnce(new Error('down'));

		const result = await outcome(
			post(boss.user.id, { email: 'new@example.com', role: 'reviewer' })
		);

		expect(result).toStrictEqual({
			email: 'failed',
			created: true,
			address: 'new@example.com',
			values: { email: 'new@example.com', role: 'reviewer' }
		});
	});

	it('gives a reviewer 403, with no row and no mail', async () => {
		const reviewer = await seedMember('rev@example.com', 'reviewer');

		const result = await outcome(
			post(reviewer.user.id, { email: 'new@example.com', role: 'reviewer' })
		);

		expect(isActionFailure(result)).toBe(true);
		expect(result).toMatchObject({ status: 403 });
		expect(await db.select().from(s.invites)).toStrictEqual([]);
		expect(t.send).not.toHaveBeenCalled();
	});

	it('gives 409 to someone in more than one workshop', async () => {
		const boss = await seedMember('boss@example.com', 'approver');
		const other = one(await db.insert(s.workshops).values({ name: 'Other' }).returning());
		await db
			.insert(s.memberships)
			.values({ userId: boss.user.id, workshopId: other.id, role: 'approver' });

		const result = await outcome(
			post(boss.user.id, { email: 'new@example.com', role: 'reviewer' })
		);

		expect(result).toMatchObject({ status: 409 });
	});

	it('gives 404 to someone in no workshop and 409 to a conflicting address', async () => {
		const loner = one(
			await db
				.insert(s.users)
				.values({ email: 'loner@example.com', name: 'L', emailVerified: true })
				.returning()
		);
		const boss = await seedMember('boss@example.com', 'approver');
		await seedMember('mate@example.com', 'reviewer', boss.workshopId);

		const none = await outcome(post(loner.id, { email: 'new@example.com', role: 'reviewer' }));
		const conflict = await outcome(
			post(boss.user.id, { email: 'mate@example.com', role: 'reviewer' })
		);

		expect(none).toMatchObject({ status: 404 });
		expect(conflict).toMatchObject({ status: 409 });
		expect((conflict as { data: { values: object } }).data.values).toStrictEqual({
			email: 'mate@example.com',
			role: 'reviewer'
		});
	});

	it.each([
		['a bad email', { email: 'not-an-email', role: 'reviewer' }, 'email'],
		[
			'an email over 254 characters',
			{ email: `${'a'.repeat(250)}@example.com`, role: 'reviewer' },
			'email'
		],
		['the role admin', { email: 'new@example.com', role: 'admin' }, 'role']
	])(
		'gives 400 with a field error for %s and never calls the service',
		async (_label, fields, field) => {
			const boss = await seedMember('boss@example.com', 'approver');
			const invite = vi.spyOn(service, 'invite');

			const result = await outcome(post(boss.user.id, fields));

			expect(isActionFailure(result)).toBe(true);
			expect(result).toMatchObject({
				status: 400,
				data: { values: { email: fields.email, role: fields.role } }
			});
			expect((result as { data: { errors: Record<string, string> } }).data.errors).toHaveProperty(
				field
			);
			expect(invite).not.toHaveBeenCalled();
			expect(t.send).not.toHaveBeenCalled();
		}
	);

	it('lets an unexpected error propagate so SvelteKit answers 500 without its message', async () => {
		const boss = await seedMember('boss@example.com', 'approver');
		vi.spyOn(service, 'invite').mockRejectedValueOnce(new Error('db exploded: secret'));

		const result = await outcome(
			post(boss.user.id, { email: 'new@example.com', role: 'reviewer' })
		);

		expect(isActionFailure(result)).toBe(false);
		expect(result).toBeInstanceOf(Error);
	});

	it('acts as the signed-in user even when the form posts an actorId', async () => {
		const boss = await seedMember('boss@example.com', 'approver');
		const reviewer = await seedMember('rev@example.com', 'reviewer', boss.workshopId);

		const asReviewer = await outcome(
			post(reviewer.user.id, { email: 'a@example.com', role: 'reviewer', actorId: boss.user.id })
		);
		const asBoss = await outcome(
			post(boss.user.id, { email: 'b@example.com', role: 'reviewer', actorId: reviewer.user.id })
		);

		expect(asReviewer).toMatchObject({ status: 403 });
		expect(asBoss).toMatchObject({ email: 'sent' });
	});

	it('refuses a request with no session', async () => {
		const result = await outcome(post(null, { email: 'a@example.com', role: 'reviewer' }));

		expect(result).toMatchObject({ status: 401 });
	});
});
