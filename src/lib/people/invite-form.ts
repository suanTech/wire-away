import { z } from 'zod';

const schema = z.object({
	errors: z.record(z.string(), z.string()).optional(),
	values: z.record(z.string(), z.string()).optional(),
	message: z.string().optional(),
	email: z.enum(['sent', 'failed']).optional(),
	created: z.boolean().optional(),
	address: z.string().optional()
});

export type InviteForm = z.infer<typeof schema>;

export function readInviteForm(form: unknown): InviteForm {
	const parsed = schema.safeParse(form);
	return parsed.success ? parsed.data : {};
}

export function inviteOutcome(form: InviteForm) {
	if (form.email === 'failed') {
		return {
			tone: 'need' as const,
			text: "Invite saved, but the email didn't send. Submit again to retry."
		};
	}
	if (form.email === 'sent' && form.created === false) {
		return {
			tone: 'info' as const,
			text: `${form.address ?? 'That address'} was already invited. The email was sent again.`
		};
	}
	if (form.email === 'sent') {
		return { tone: 'info' as const, text: `Invite sent to ${form.address ?? 'that address'}.` };
	}
	if (form.message !== undefined) {
		return { tone: 'need' as const, text: form.message };
	}
	return null;
}
