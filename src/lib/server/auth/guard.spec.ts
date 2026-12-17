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

function setup(signedIn: boolean) {
	const deps: GuardDeps = {
		handleAuthRequest: vi.fn(() => Promise.resolve(new Response('auth'))),
		getSession: vi.fn(() => Promise.resolve(signedIn ? { user, session } : null))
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
});
