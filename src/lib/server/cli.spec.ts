import { describe, expect, it } from 'vitest';
import { bootstrap, type CliEnv } from './cli.ts';

const env: CliEnv = {
	databaseUrl: undefined,
	baseUrl: 'http://localhost:5173',
	resendApiKey: undefined,
	mailFrom: undefined,
	production: false
};

describe('bootstrap cli', () => {
	it('prints usage for a missing email', async () => {
		const outcome = await bootstrap(['Shop'], env);

		expect(outcome.ok).toBe(false);
		expect(outcome.lines[0]).toBe('Usage: pnpm workshop:bootstrap <workshop name or id> <email>');
	});

	it('refuses an invalid email and one over 254 characters', async () => {
		const tooLong = `${'a'.repeat(250)}@example.com`;

		expect((await bootstrap(['Shop', 'nope'], env)).ok).toBe(false);
		const outcome = await bootstrap(['Shop', tooLong], env);

		expect(outcome.ok).toBe(false);
		expect(outcome.lines.join('\n')).toContain('That email address is too long.');
	});

	it('names a missing DATABASE_URL after validating the arguments', async () => {
		expect(await bootstrap(['Shop', 'a@example.com'], env)).toStrictEqual({
			ok: false,
			lines: ['DATABASE_URL is not set']
		});
	});

	it('refuses a production run without the mail settings before touching the database', async () => {
		const production = {
			...env,
			databaseUrl: 'postgres://nobody@127.0.0.1:1/none',
			production: true
		};

		const outcome = await bootstrap(['Shop', 'a@example.com'], production);

		expect(outcome.ok).toBe(false);
		expect(outcome.lines.join(' ')).toContain('RESEND_API_KEY is not set');
	});
});
