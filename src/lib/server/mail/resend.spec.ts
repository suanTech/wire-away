import { describe, expect, it, vi } from 'vitest';
import { MailError } from './port.ts';
import { createResendMailer, type ResendClient } from './resend.ts';

type Send = ResendClient['emails']['send'];

const mail = {
	to: 'mixed@example.com',
	subject: 'Hello',
	text: 'plain',
	html: '<p>html</p>'
};

function clientReturning(result: ReturnType<Send>) {
	const send = vi.fn<Send>(() => result);
	return { client: { emails: { send } }, send };
}

describe('resend mailer', () => {
	it('sends one message from MAIL_FROM to the single recipient, with no cc, bcc or replyTo', async () => {
		const { client, send } = clientReturning(Promise.resolve({ data: { id: '1' }, error: null }));

		await createResendMailer({
			apiKey: 'key',
			from: 'Wire Away <invites@example.com>',
			client
		}).send(mail);

		expect(send).toHaveBeenCalledTimes(1);
		expect(send).toHaveBeenCalledWith({
			from: 'Wire Away <invites@example.com>',
			to: ['mixed@example.com'],
			subject: 'Hello',
			text: 'plain',
			html: '<p>html</p>'
		});
		const [payload] = send.mock.calls[0] ?? [];
		expect(Object.keys(payload ?? {}).sort()).toStrictEqual([
			'from',
			'html',
			'subject',
			'text',
			'to'
		]);
	});

	it('throws a MailError named after the API error when the SDK returns one', async () => {
		const { client } = clientReturning(
			Promise.resolve({ data: null, error: { name: 'validation_error' } })
		);
		const mailer = createResendMailer({ apiKey: 'key', from: 'a@example.com', client });

		const failure = await mailer.send(mail).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(MailError);
		expect(failure).toMatchObject({ name: 'validation_error' });
	});

	it('names an API error that arrives without a name', async () => {
		const { client } = clientReturning(Promise.resolve({ data: null, error: {} }));
		const mailer = createResendMailer({ apiKey: 'key', from: 'a@example.com', client });

		await expect(mailer.send(mail)).rejects.toMatchObject({ name: 'resend_error' });
	});

	it('treats a response with neither data nor error as a failure', async () => {
		const { client } = clientReturning(Promise.resolve({ data: null, error: null }));
		const mailer = createResendMailer({ apiKey: 'key', from: 'a@example.com', client });

		await expect(mailer.send(mail)).rejects.toMatchObject({ name: 'resend_no_data' });
	});

	it('throws a MailError when the request rejects', async () => {
		const network = Object.assign(new Error('socket hang up for mixed@example.com'), {
			name: 'network_error'
		});
		const { client } = clientReturning(Promise.reject(network));
		const mailer = createResendMailer({ apiKey: 'key', from: 'a@example.com', client });

		const failure = await mailer.send(mail).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(MailError);
		expect(failure).toMatchObject({ name: 'network_error' });
	});

	it('names a rejection by its error name', async () => {
		const { client } = clientReturning(Promise.reject(new Error('boom')));
		const mailer = createResendMailer({ apiKey: 'key', from: 'a@example.com', client });

		await expect(mailer.send(mail)).rejects.toMatchObject({ name: 'Error' });
	});
});
