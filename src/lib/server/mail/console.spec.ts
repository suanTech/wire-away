import { describe, expect, it, vi } from 'vitest';
import { createConsoleMailer } from './console.ts';

describe('console mailer', () => {
	it('prints the recipient, subject and text instead of sending', async () => {
		const lines: string[] = [];

		await createConsoleMailer((line) => lines.push(line)).send({
			to: 'a@example.com',
			subject: 'Hello',
			text: 'Body text',
			html: '<p>x</p>'
		});

		expect(lines).toStrictEqual(['[mail] to: a@example.com\n[mail] subject: Hello\nBody text']);
	});

	it('writes to the console by default', async () => {
		const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

		await createConsoleMailer().send({ to: 'a@example.com', subject: 's', text: 't', html: 'h' });

		expect(spy).toHaveBeenCalledTimes(1);
		spy.mockRestore();
	});
});
