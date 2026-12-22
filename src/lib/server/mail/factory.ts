import { createConsoleMailer } from './console.ts';
import type { Mailer } from './port.ts';
import { createResendMailer, type ResendClient } from './resend.ts';

export type MailConfig = {
	apiKey: string | undefined;
	from: string | undefined;
	production: boolean;
};

type MailDeps = { client?: ResendClient; console?: Mailer };

function choose(config: MailConfig, deps: MailDeps): Mailer {
	if (config.apiKey) {
		if (!config.from) {
			throw new Error('MAIL_FROM is not set');
		}
		return createResendMailer({
			apiKey: config.apiKey,
			from: config.from,
			...(deps.client && { client: deps.client })
		});
	}
	if (config.production) {
		throw new Error('RESEND_API_KEY is not set');
	}
	return deps.console ?? createConsoleMailer();
}

export function assertMailConfig(config: MailConfig) {
	if (!config.production) {
		return;
	}
	if (!config.apiKey) {
		throw new Error('RESEND_API_KEY is not set');
	}
	if (!config.from) {
		throw new Error('MAIL_FROM is not set');
	}
}

export function createMailer(config: MailConfig, deps: MailDeps = {}): Mailer {
	return { send: async (mail) => choose(config, deps).send(mail) };
}
