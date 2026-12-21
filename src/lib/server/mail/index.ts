import { dev } from '$app/env';
import { MAIL_FROM, RESEND_API_KEY } from '$app/env/private';
import { assertMailConfig, createMailer, type MailConfig } from './factory.ts';
import type { Mailer } from './port.ts';

let current: Mailer | undefined;

export function getMailer() {
	if (!current) {
		const config: MailConfig = { apiKey: RESEND_API_KEY, from: MAIL_FROM, production: !dev };
		assertMailConfig(config);
		current = createMailer(config);
	}
	return current;
}
