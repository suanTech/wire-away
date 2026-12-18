import { isRedirect } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actions, load } from './+page.server';

const auth = vi.hoisted(() => ({
	api: { signInSocial: vi.fn<() => Promise<{ url?: string }>>() }
}));

vi.mock('#lib/server/auth/index.ts', () => ({ getAuth: () => auth }));

type LoadEvent = Parameters<typeof load>[0];

async function thrown(run: () => unknown) {
	try {
		await run();
	} catch (error) {
		return error;
	}
	return null;
}

function loadWith(path: string, signedIn = false) {
	const event = {
		url: new URL(path, 'http://localhost:5173'),
		locals: { user: signedIn ? { id: 'u' } : null, session: null }
	} as unknown as LoadEvent;
	return load(event);
}

describe('/sign-in load', () => {
	it('sends a signed-in user home', async () => {
		const error = await thrown(() => loadWith('/sign-in', true));

		expect(isRedirect(error)).toBe(true);
		expect(error).toMatchObject({ status: 303, location: '/' });
	});

	it('shows nothing extra without an error', () => {
		expect(loadWith('/sign-in')).toStrictEqual({ problem: null });
	});

	it.each([
		'unable_to_create_user',
		'unable_to_create_session',
		'unable_to_link_account',
		'account_not_linked'
	])('says the account has no access for %s', (code) => {
		expect(loadWith(`/sign-in?error=${code}`)).toStrictEqual({ problem: 'no-access' });
	});

	it.each(['access_denied', 'state_mismatch', 'please_restart_the_process'])(
		'asks the person to try again for %s',
		(code) => {
			expect(loadWith(`/sign-in?error=${code}`)).toStrictEqual({ problem: 'retry' });
		}
	);
});

describe('/sign-in action', () => {
	beforeEach(() => {
		auth.api.signInSocial.mockReset();
	});

	it('starts Google sign-in and redirects to Google', async () => {
		const google = 'https://accounts.google.com/o/oauth2/v2/auth?state=abc';
		auth.api.signInSocial.mockResolvedValue({ url: google });

		const error = await thrown(() => actions.default());

		expect(auth.api.signInSocial).toHaveBeenCalledWith({
			body: { provider: 'google', callbackURL: '/', errorCallbackURL: '/sign-in' }
		});
		expect(isRedirect(error)).toBe(true);
		expect(error).toMatchObject({ status: 303, location: google });
	});

	it('refuses to redirect anywhere but Google', async () => {
		auth.api.signInSocial.mockResolvedValue({ url: 'https://evil.example.com/' });

		const error = await thrown(() => actions.default());

		expect(isRedirect(error)).toBe(false);
		expect(error).toBeInstanceOf(Error);
	});

	it('fails when Better Auth returns no redirect URL', async () => {
		auth.api.signInSocial.mockResolvedValue({});

		await expect(actions.default()).rejects.toThrow('Google sign-in did not return a redirect URL');
	});
});
