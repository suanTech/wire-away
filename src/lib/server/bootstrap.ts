import type { InviteService } from './invites/service.ts';
import type { WorkshopService } from './workshops/service.ts';

type Services = { workshops: WorkshopService; invites: InviteService };

export async function runBootstrap(services: Services, ref: string, email: string) {
	try {
		const workshop = await services.workshops.resolve(ref);
		const result = await services.invites.bootstrapApprover({ workshopId: workshop.id, email });
		if (result.email === 'failed') {
			return {
				ok: false,
				lines: [
					`Invited ${result.invite.email} to "${workshop.name}", invite saved, email failed; rerun to retry`
				]
			};
		}
		return {
			ok: true,
			lines: [
				`Invited ${result.invite.email} as an approver of "${workshop.name}" and sent the email`
			]
		};
	} catch (error) {
		return { ok: false, lines: [error instanceof Error ? error.message : 'Bootstrap failed'] };
	}
}
