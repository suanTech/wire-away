import { dev } from '$app/env';
import { MAIL_FROM, RESEND_API_KEY } from '$app/env/private';
import { createMailer } from './factory.ts';
import type { Mailer } from './port.ts';

let current: Mailer | undefined;

export function getMailer() {
	current ??= createMailer({ apiKey: RESEND_API_KEY, from: MAIL_FROM, production: !dev });
	return current;
}
