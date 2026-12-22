import { describe, expect, it } from 'vitest';
import { e2eDatabaseUrl, e2eSecret } from '../../e2e/env.ts';
import * as server from './verify-server.ts';
import { mailRecord, runSha, serverEnv } from './verify-server.ts';

describe('serverEnv', () => {
	it('uses the same database and secret as the e2e harness', () => {
		expect(server.e2eDatabaseUrl).toBe(e2eDatabaseUrl);
		expect(server.e2eSecret).toBe(e2eSecret);
	});

	it('points every origin setting at the chosen port on loopback', () => {
		const env = serverEnv(4321, '/bin');
		expect([env.HOST, env.PORT, env.ORIGIN, env.BETTER_AUTH_URL]).toStrictEqual([
			'127.0.0.1',
			'4321',
			'http://127.0.0.1:4321',
			'http://127.0.0.1:4321'
		]);
	});

	it('carries no mail or developer settings', () => {
		const names = Object.keys(serverEnv(1, '/bin'));
		expect(names.sort()).toStrictEqual(
			[
				'BETTER_AUTH_SECRET',
				'BETTER_AUTH_URL',
				'DATABASE_URL',
				'GOOGLE_CLIENT_ID',
				'GOOGLE_CLIENT_SECRET',
				'HOST',
				'NODE_ENV',
				'ORIGIN',
				'PATH',
				'PORT'
			].sort()
		);
	});
});

describe('mailRecord', () => {
	const line = JSON.stringify({ event: 'mail_captured', to: 'a', subject: 'b', text: 'c' });

	it('returns a captured mail line unchanged', () => {
		expect(mailRecord(line)).toBe(line);
	});

	it.each([
		'[mail] to: someone',
		'',
		'{not json',
		JSON.stringify({ event: 'something_else' }),
		JSON.stringify(['mail_captured']),
		'null'
	])('ignores %j', (other) => {
		expect(mailRecord(other)).toBeUndefined();
	});
});

describe('runSha', () => {
	const merge = 'a'.repeat(40);
	const head = 'b'.repeat(40);

	it('uses the PR head when the workflow supplies it', () => {
		expect(runSha({ HEAD_SHA: head }, merge)).toBe(head);
	});

	it('falls back to the checked-out commit without one', () => {
		expect(runSha({}, merge)).toBe(merge);
		expect(runSha({ HEAD_SHA: '' }, merge)).toBe(merge);
	});

	it('refuses a value that is not a commit sha', () => {
		expect(() => runSha({ HEAD_SHA: '../x' }, merge)).toThrow('HEAD_SHA');
	});
});
