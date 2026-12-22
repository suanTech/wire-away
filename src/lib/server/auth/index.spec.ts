import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
	BETTER_AUTH_SECRET: undefined as string | undefined,
	BETTER_AUTH_URL: undefined as string | undefined,
	GOOGLE_CLIENT_ID: undefined as string | undefined,
	GOOGLE_CLIENT_SECRET: undefined as string | undefined,
	RESEND_API_KEY: undefined as string | undefined,
	MAIL_FROM: undefined as string | undefined
}));

vi.mock('$app/env/private', () => env);
vi.mock('$app/env', () => ({ dev: true }));
vi.mock('$app/server', () => ({ getRequestEvent: () => undefined }));
vi.mock('#lib/server/db/index.ts', () => ({ getDb: () => ({}) }));

const configured = {
	BETTER_AUTH_SECRET: 'test-secret-that-is-at-least-32-characters',
	BETTER_AUTH_URL: 'http://localhost:5173',
	GOOGLE_CLIENT_ID: 'test-client-id',
	GOOGLE_CLIENT_SECRET: 'test-client-secret'
};

async function load() {
	vi.resetModules();
	return import('./index.ts');
}

describe('auth configuration', () => {
	beforeEach(() => {
		Object.assign(env, configured);
	});

	it.each(Object.keys(configured))('fails loudly when %s is missing', async (name) => {
		Object.assign(env, { [name]: undefined });
		const { getAuth } = await load();

		expect(() => getAuth()).toThrow(`${name} is not set`);
	});

	it('builds one Better Auth instance from the environment and reuses it', async () => {
		const { getAuth } = await load();

		const auth = getAuth();

		expect(auth.options.baseURL).toBe('http://localhost:5173');
		expect(auth.options.socialProviders.google.clientId).toBe('test-client-id');
		expect(getAuth()).toBe(auth);
	});
});
