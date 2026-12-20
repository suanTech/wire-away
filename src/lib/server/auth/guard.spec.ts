import { isRedirect, type RequestEvent } from '@sveltejs/kit';
import type { Session, User } from 'better-auth';
import { describe, expect, it, vi } from 'vitest';
import { createGuard, type GuardDeps } from './guard';

const user: User = {
	id: '00000000-0000-4000-8000-000000000001',
	email: 'person@example.com',
	name: 'Person',
	emailVerified: true,
	image: null,
	createdAt: new Date(),
	updatedAt: new Date()
};

const session: Session = {
	id: '00000000-0000-4000-8000-000000000002',
	userId: user.id,
	token: 'token',
	expiresAt: new Date(Date.now() + 60_000),
	createdAt: new Date(),
	updatedAt: new Date(),
	ipAddress: null,
	userAgent: null
};

function setup(signedIn: boolean, access = true) {
	const deps: GuardDeps = {
		handleAuthRequest: vi.fn(() => Promise.resolve(new Response('auth'))),
		getSession: vi.fn(() => Promise.resolve(signedIn ? { user, session } : null)),
		hasAccess: vi.fn(() => Promise.resolve(access)),
		revokeSessions: vi.fn(() => Promise.resolve())
	};
	const resolve = vi.fn(() => Promise.resolve(new Response('page')));
	const handle = createGuard(deps);
	const run = async (path: string) => {
		const url = new URL(path, 'http://localhost:5173');
		const event = {
			url,
			request: new Request(url),
			locals: {}
		} as unknown as RequestEvent;
		try {
			const response = await handle({ event, resolve });
			return { response, locals: event.locals, redirect: null };
		} catch (error) {
			if (isRedirect(error)) {
				return { response: null, locals: event.locals, redirect: error };
			}
			throw error;
		}
	};
	return { deps, resolve, run };
}

describe('route guard', () => {
	it('redirects anonymous visitors to the sign-in page', async () => {
		const { resolve, run } = setup(false);

		const result = await run('/jobs/123');

		expect(result.redirect).toMatchObject({ status: 303, location: '/sign-in' });
		expect(resolve).not.toHaveBeenCalled();
		expect(result.locals).toStrictEqual({ user: null, session: null });
	});

	it('redirects anonymous visitors away from the home page', async () => {
		const { run } = setup(false);

		const result = await run('/');

		expect(result.redirect).toMatchObject({ status: 303, location: '/sign-in' });
	});

	it('lets anonymous visitors reach the sign-in page', async () => {
		const { resolve, run } = setup(false);

		const result = await run('/sign-in');

		expect(result.redirect).toBeNull();
		expect(await result.response?.text()).toBe('page');
		expect(resolve).toHaveBeenCalledOnce();
	});

	it('does not treat paths that only start with the sign-in path as public', async () => {
		const { run } = setup(false);

		const result = await run('/sign-in-elsewhere');

		expect(result.redirect).toMatchObject({ status: 303, location: '/sign-in' });
	});

	it('hands auth endpoints to Better Auth without a session lookup', async () => {
		const { deps, resolve, run } = setup(false);

		const result = await run('/api/auth/callback/google?code=abc');

		expect(await result.response?.text()).toBe('auth');
		expect(deps.handleAuthRequest).toHaveBeenCalledOnce();
		expect(deps.getSession).not.toHaveBeenCalled();
		expect(resolve).not.toHaveBeenCalled();
	});

	it('does not hand look-alike paths to Better Auth', async () => {
		const { deps, run } = setup(false);

		const result = await run('/api/authx');

		expect(deps.handleAuthRequest).not.toHaveBeenCalled();
		expect(result.redirect).toMatchObject({ status: 303, location: '/sign-in' });
	});

	it('puts the signed-in user and session on locals and resolves the page', async () => {
		const { resolve, run } = setup(true);

		const result = await run('/jobs/123');

		expect(result.redirect).toBeNull();
		expect(await result.response?.text()).toBe('page');
		expect(resolve).toHaveBeenCalledOnce();
		expect(result.locals).toStrictEqual({ user, session });
	});

	it('does not look up access or revoke anything for anonymous visitors', async () => {
		const { deps, run } = setup(false);

		await run('/jobs/123');

		expect(deps.hasAccess).not.toHaveBeenCalled();
		expect(deps.revokeSessions).not.toHaveBeenCalled();
	});

	it('checks access for the signed-in user on every request', async () => {
		const { deps, run } = setup(true);

		await run('/jobs/123');

		expect(deps.hasAccess).toHaveBeenCalledWith(user.id);
		expect(deps.revokeSessions).not.toHaveBeenCalled();
	});

	it('revokes and redirects a signed-in user who has lost access', async () => {
		const { deps, resolve, run } = setup(true, false);

		const result = await run('/jobs/123');

		expect(result.redirect).toMatchObject({ status: 303, location: '/sign-in' });
		expect(deps.revokeSessions).toHaveBeenCalledWith(user.id);
		expect(resolve).not.toHaveBeenCalled();
		expect(result.locals).toStrictEqual({ user: null, session: null });
	});

	it('renders the sign-in page for a user who lost access without redirecting in a loop', async () => {
		const { deps, resolve, run } = setup(true, false);

		const result = await run('/sign-in');

		expect(result.redirect).toBeNull();
		expect(resolve).toHaveBeenCalledOnce();
		expect(deps.revokeSessions).toHaveBeenCalledWith(user.id);
		expect(result.locals).toStrictEqual({ user: null, session: null });
	});

	it('answers 401 to a session-bearing auth request from a user who lost access', async () => {
		const { deps, run } = setup(true, false);

		const result = await run('/api/auth/get-session');

		expect(result.response?.status).toBe(401);
		expect(deps.revokeSessions).toHaveBeenCalledWith(user.id);
		expect(deps.handleAuthRequest).not.toHaveBeenCalled();
	});

	it('passes auth requests from users with access through to Better Auth', async () => {
		const { deps, run } = setup(true);

		const result = await run('/api/auth/get-session');

		expect(await result.response?.text()).toBe('auth');
		expect(deps.handleAuthRequest).toHaveBeenCalledOnce();
	});

	it.each(['/api/auth/sign-in/social', '/api/auth/callback/google'])(
		'does not check access on %s',
		async (path) => {
			const { deps, run } = setup(true, false);

			const result = await run(path);

			expect(await result.response?.text()).toBe('auth');
			expect(deps.getSession).not.toHaveBeenCalled();
		}
	);
});
