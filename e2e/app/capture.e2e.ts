type CapturedMail = { to: string; subject: string; text: string };

export function capture({ to, subject, text }: CapturedMail) {
	process.stdout.write(`${JSON.stringify({ event: 'mail_captured', to, subject, text })}\n`);
}
