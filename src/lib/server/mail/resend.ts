import { Resend } from 'resend';
import { MailError, type Mailer } from './port.ts';

export type ResendClient = {
	emails: {
		send: (payload: {
			from: string;
			to: string[];
			subject: string;
			text: string;
			html: string;
		}) => Promise<{ data: unknown; error: { name?: string } | null }>;
	};
};

type ResendConfig = { apiKey: string; from: string; client?: ResendClient };

function failureName(error: unknown) {
	return error instanceof Error ? error.name : 'unknown_error';
}

export function createResendMailer(config: ResendConfig): Mailer {
	const client = config.client ?? new Resend(config.apiKey);
	return {
		send: async (mail) => {
			let result;
			try {
				result = await client.emails.send({
					from: config.from,
					to: [mail.to],
					subject: mail.subject,
					text: mail.text,
					html: mail.html
				});
			} catch (error) {
				throw new MailError(failureName(error), { cause: error });
			}
			if (result.error) {
				throw new MailError(result.error.name || 'resend_error');
			}
			if (!result.data) {
				throw new MailError('resend_no_data');
			}
		}
	};
}
