import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
	RESEND_API_KEY: undefined as string | undefined,
	MAIL_FROM: undefined as string | undefined
}));
const mode = vi.hoisted(() => ({ dev: false }));

vi.mock('$app/env/private', () => env);
vi.mock('$app/env', () => mode);

const hook = vi.hoisted(() => ({ capture: undefined as ((mail: unknown) => void) | undefined }));

vi.mock('#lib/server/mail/capture.ts', () => hook);

async function load() {
	vi.resetModules();
	return import('./index.ts');
}

describe('mailer wiring', () => {
	beforeEach(() => {
		env.RESEND_API_KEY = undefined;
		env.MAIL_FROM = undefined;
		mode.dev = false;
		hook.capture = undefined;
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

	it('forwards mail to the capture hook in production without any mail config', async () => {
		const captured: unknown[] = [];
		hook.capture = (mail) => captured.push(mail);
		const { getMailer } = await load();
		const mail = { to: 'a@example.test', subject: 's', text: 't', html: 'h' };

		await getMailer().send(mail);

		expect(captured).toStrictEqual([mail]);
	});

	it('prefers the capture hook over a configured mail key, and reuses one mailer', async () => {
		env.RESEND_API_KEY = 're_key';
		env.MAIL_FROM = 'Wire Away <a@example.com>';
		const captured: unknown[] = [];
		hook.capture = (mail) => captured.push(mail);
		const { getMailer } = await load();

		await getMailer().send({ to: 'a@example.test', subject: 's', text: 't', html: 'h' });

		expect(captured).toHaveLength(1);
		expect(getMailer()).toBe(getMailer());
	});
});
