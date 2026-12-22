import { describe, expect, it, vi } from 'vitest';
import { log } from './log.ts';

describe('log', () => {
	it('writes exactly the four invite_email_failed fields as one JSON line', () => {
		const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const entry = {
			event: 'invite_email_failed' as const,
			inviteId: 'i-1',
			workshopId: 'w-1',
			errorName: 'validation_error',
			address: 'secret@example.com'
		};

		log(entry);

		expect(spy).toHaveBeenCalledTimes(1);
		const line = (spy.mock.calls[0] as [string])[0];
		expect(JSON.parse(line) as unknown).toStrictEqual({
			event: 'invite_email_failed',
			inviteId: 'i-1',
			workshopId: 'w-1',
			errorName: 'validation_error'
		});
		expect(line).not.toContain('secret@example.com');
		spy.mockRestore();
	});
});
