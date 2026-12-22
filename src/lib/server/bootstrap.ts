import type { InviteService } from './invites/service.ts';

export async function runBootstrap(
	services: { invites: InviteService },
	workshop: string,
	email: string
) {
	try {
		const result = await services.invites.bootstrapApprover({ workshop, email });
		if (result.email === 'failed') {
			return {
				ok: false,
				lines: [
					`Invited ${result.invite.email} to "${result.workshopName}", invite saved, email failed; rerun to retry`
				]
			};
		}
		return {
			ok: true,
			lines: [
				`Invited ${result.invite.email} as an approver of "${result.workshopName}" and sent the email`
			]
		};
	} catch (error) {
		return { ok: false, lines: [error instanceof Error ? error.message : 'Bootstrap failed'] };
	}
}
