import { isRedirect } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { actions } from './+page.server';

const auth = vi.hoisted(() => ({
	api: { signOut: vi.fn(() => Promise.resolve({ success: true })) }
}));

vi.mock('#lib/server/auth/index.ts', () => ({ getAuth: () => auth, signInPath: '/sign-in' }));

type ActionEvent = Parameters<typeof actions.signOut>[0];

describe('signOut action', () => {
	it('ends the Better Auth session with the request headers and goes to sign-in', async () => {
		const request = new Request('http://localhost:5173/?/signOut', {
			method: 'POST',
			headers: { cookie: 'better-auth.session_token=abc' }
		});
		let error: unknown = null;

		try {
			await actions.signOut({ request } as ActionEvent);
		} catch (caught) {
			error = caught;
		}

		expect(auth.api.signOut).toHaveBeenCalledWith({ headers: request.headers });
		expect(isRedirect(error)).toBe(true);
		expect(error).toMatchObject({ status: 303, location: '/sign-in' });
	});
});
