import { DrizzleQueryError } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleError } from './hooks.server';

vi.mock('#lib/server/auth/index.ts', () => ({ guard: vi.fn() }));

type ErrorEvent = Parameters<typeof handleError>[0];

function report(error: unknown) {
	return handleError({
		error,
		event: {},
		status: 500,
		message: 'Internal Error'
	} as unknown as ErrorEvent);
}

describe('handleError', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('logs only the event, error name and code for a database error carrying an email', async () => {
		const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const cause = Object.assign(new Error('duplicate key for secret@example.com'), {
			code: '23505'
		});
		const error = new DrizzleQueryError(
			'insert into invites (email) values ($1)',
			['secret@example.com'],
			cause
		);

		const result = await report(error);

		expect(spy).toHaveBeenCalledTimes(1);
		const line = (spy.mock.calls[0] as [string])[0];
		expect(JSON.parse(line) as unknown).toStrictEqual({
			event: 'unhandled',
			errorName: 'DrizzleQueryError',
			code: '23505'
		});
		expect(JSON.stringify(spy.mock.calls)).not.toContain('secret@example.com');
		expect(result).toStrictEqual({ message: 'Something went wrong' });
	});

	it('never logs the message of an ordinary error and returns a generic message', async () => {
		const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

		const result = await report(new Error('db exploded for secret@example.com'));

		expect(JSON.stringify(spy.mock.calls)).not.toContain('secret@example.com');
		expect(JSON.parse((spy.mock.calls[0] as [string])[0]) as unknown).toStrictEqual({
			event: 'unhandled',
			errorName: 'Error',
			code: 'none'
		});
		expect(result).toStrictEqual({ message: 'Something went wrong' });
	});

	it('copes with a thrown non-error and a hostile error name or code', async () => {
		const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const hostile = Object.assign(new Error('x'), { name: 'a@b.c now', code: 'x@y.z please' });

		await report('boom');
		await report(hostile);

		const lines = spy.mock.calls.map((call) => JSON.parse((call as [string])[0]) as unknown);
		expect(lines).toStrictEqual([
			{ event: 'unhandled', errorName: 'unknown', code: 'none' },
			{ event: 'unhandled', errorName: 'Error', code: 'none' }
		]);
	});
});
