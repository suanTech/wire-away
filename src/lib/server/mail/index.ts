import { dev } from '$app/env';
import { MAIL_FROM, RESEND_API_KEY } from '$app/env/private';
import { capture } from '#lib/server/mail/capture.ts';
import { createConsoleMailer } from './console.ts';
import { assertMailConfig, createMailer, type MailConfig } from './factory.ts';
import type { Mailer } from './port.ts';

let current: Mailer | undefined;

function createConfiguredMailer() {
	const config: MailConfig = { apiKey: RESEND_API_KEY, from: MAIL_FROM, production: !dev };
	assertMailConfig(config);
	return createMailer(config);
}

export function getMailer() {
	current ??= capture ? createConsoleMailer(undefined, capture) : createConfiguredMailer();
	return current;
}
