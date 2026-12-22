import type { Mail, Mailer } from './port.ts';

function writeToConsole(line: string) {
	console.log(line);
}

export function createConsoleMailer(
	write: (line: string) => void = writeToConsole,
	capture?: (mail: Mail) => void
): Mailer {
	return {
		send: (mail: Mail) => {
			write(`[mail] to: ${mail.to}\n[mail] subject: ${mail.subject}\n${mail.text}`);
			capture?.(mail);
			return Promise.resolve();
		}
	};
}
