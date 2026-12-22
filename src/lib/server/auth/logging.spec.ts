import { DrizzleQueryError } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { openTestDb } from '#lib/server/db/test-db.ts';
import type { InviteService, Log } from '#lib/server/invites/service.ts';
import { authLogger } from '#lib/server/log.ts';
import { createTestAuth } from './test-auth';

const secret = 'secret@example.com';
const token = 'session-token-abc123';

function leakyError() {
	return new DrizzleQueryError(
		'insert into sessions (token) values ($1)',
		[secret, token],
		Object.assign(new Error(`duplicate key ${secret} ${token}`), { code: '23505' })
	);
}

describe('Better Auth logging', () => {
	let db: Awaited<ReturnType<typeof openTestDb>>['db'];

	beforeAll(async () => {
		({ db } = await openTestDb());
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('reduces any error it is given to a name and a code', () => {
		const sink = vi.fn<Log>();

		authLogger(sink)('error', `failed for ${secret}`, 'Error', leakyError());

		expect(sink).toHaveBeenCalledExactlyOnceWith({
			event: 'unhandled',
			errorName: 'DrizzleQueryError',
			code: '23505'
		});
	});

	it('sends the library logger through the safe sink and never to the console', async () => {
		const sink = vi.fn<Log>();
		const spies = [
			vi.spyOn(console, 'error').mockImplementation(() => undefined),
			vi.spyOn(console, 'warn').mockImplementation(() => undefined),
			vi.spyOn(console, 'log').mockImplementation(() => undefined)
		];
		const invites = {
			mayCreateUser: () => Promise.reject(leakyError()),
			mayBindAccount: () => Promise.resolve(true),
			hasAccess: () => Promise.resolve(true),
			acceptOnSignIn: () => Promise.resolve(0),
			settleSession: () => Promise.resolve()
		} as unknown as InviteService;
		const { auth, signInWithGoogle } = createTestAuth(db, invites, { log: sink });

		await signInWithGoogle(secret).catch(() => undefined);
		(await auth.$context).logger.error('callback failed', leakyError());

		const everything = JSON.stringify([sink.mock.calls, ...spies.map((spy) => spy.mock.calls)]);
		expect(sink).toHaveBeenCalled();
		expect(everything).not.toContain(secret);
		expect(everything).not.toContain(token);
		expect(spies.flatMap((spy) => spy.mock.calls)).toStrictEqual([]);
	});
});
