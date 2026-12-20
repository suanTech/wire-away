export type Mail = { to: string; subject: string; text: string; html: string };

export type Mailer = { send: (mail: Mail) => Promise<void> };

export class MailError extends Error {
	constructor(name: string, options?: ErrorOptions) {
		super(name, options);
		this.name = name;
	}
}
