import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
	RESEND_API_KEY: undefined as string | undefined,
	MAIL_FROM: undefined as string | undefined
}));
const mode = vi.hoisted(() => ({ dev: false }));

vi.mock('$app/env/private', () => env);
vi.mock('$app/env', () => mode);

async function load() {
	vi.resetModules();
	return import('./index.ts');
}

describe('mailer wiring', () => {
	beforeEach(() => {
		env.RESEND_API_KEY = undefined;
		env.MAIL_FROM = undefined;
		mode.dev = false;
	});

	it('refuses to start in production without RESEND_API_KEY', async () => {
		env.MAIL_FROM = 'Wire Away <a@example.com>';
		const { getMailer } = await load();

		expect(() => getMailer()).toThrow('RESEND_API_KEY is not set');
	});

	it('refuses to start in production without MAIL_FROM', async () => {
		env.RESEND_API_KEY = 're_key';
		const { getMailer } = await load();

		expect(() => getMailer()).toThrow('MAIL_FROM is not set');
	});

	it('starts in production with both set, and reuses one mailer', async () => {
		env.RESEND_API_KEY = 're_key';
		env.MAIL_FROM = 'Wire Away <a@example.com>';
		const { getMailer } = await load();

		expect(getMailer()).toBe(getMailer());
	});

	it('starts in development with neither set and uses the console', async () => {
		mode.dev = true;
		const { getMailer } = await load();

		expect(getMailer()).toBeDefined();
	});
});
