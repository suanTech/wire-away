import { describe, expect, it, vi } from 'vitest';
import { createMailer } from './factory.ts';
import type { Mailer } from './port.ts';
import type { ResendClient } from './resend.ts';

const mail = { to: 'a@example.com', subject: 's', text: 't', html: 'h' };

function fakes() {
	const consoleSend = vi.fn<Mailer['send']>(() => Promise.resolve());
	const resendSend = vi.fn<ResendClient['emails']['send']>(() =>
		Promise.resolve({ data: { id: '1' }, error: null })
	);
	return {
		console: { send: consoleSend },
		client: { emails: { send: resendSend } },
		consoleSend,
		resendSend
	};
}

describe('mailer factory', () => {
	it('refuses to send in production without RESEND_API_KEY, and never uses the console', async () => {
		const { console: consoleMailer, consoleSend } = fakes();
		const mailer = createMailer(
			{ apiKey: undefined, from: 'a@example.com', production: true },
			{ console: consoleMailer }
		);

		await expect(mailer.send(mail)).rejects.toThrow('RESEND_API_KEY is not set');
		expect(consoleSend).not.toHaveBeenCalled();
	});

	it('treats an empty key as unset', async () => {
		const mailer = createMailer({ apiKey: '', from: 'a@example.com', production: true });

		await expect(mailer.send(mail)).rejects.toThrow('RESEND_API_KEY is not set');
	});

	it('refuses a key without MAIL_FROM', async () => {
		const { client, resendSend } = fakes();
		const mailer = createMailer({ apiKey: 'key', from: undefined, production: true }, { client });

		await expect(mailer.send(mail)).rejects.toThrow('MAIL_FROM is not set');
		expect(resendSend).not.toHaveBeenCalled();
	});

	it('uses Resend when a key and sender are set', async () => {
		const { client, resendSend, console: consoleMailer, consoleSend } = fakes();
		const mailer = createMailer(
			{ apiKey: 'key', from: 'sender@example.com', production: true },
			{ client, console: consoleMailer }
		);

		await mailer.send(mail);

		expect(resendSend).toHaveBeenCalledTimes(1);
		expect(consoleSend).not.toHaveBeenCalled();
	});

	it('uses the console outside production when there is no key', async () => {
		const { console: consoleMailer, consoleSend, client, resendSend } = fakes();
		const mailer = createMailer(
			{ apiKey: undefined, from: undefined, production: false },
			{ client, console: consoleMailer }
		);

		await mailer.send(mail);

		expect(consoleSend).toHaveBeenCalledWith(mail);
		expect(resendSend).not.toHaveBeenCalled();
	});
});
