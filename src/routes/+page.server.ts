import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { requireActor } from '#lib/server/auth/actor.ts';
import { getAuth, signInPath } from '#lib/server/auth/index.ts';
import { parseForm } from '#lib/server/forms.ts';
import { getInvites } from '#lib/server/invites/index.ts';
import { MemberError, type MemberErrorCode } from '#lib/server/invites/service.ts';
import type { Actions } from './$types';

const inviteSchema = z.object({
	email: z
		.string({ error: 'Enter an email address.' })
		.trim()
		.max(254, 'That email address is too long.')
		.pipe(z.email('Enter a valid email address.')),
	role: z.enum(['reviewer', 'approver'], { error: 'Choose a role.' })
});

const statusOf: Record<MemberErrorCode, number> = {
	forbidden: 403,
	conflict: 409,
	no_workshop: 404,
	many_workshops: 409
};

export const actions = {
	signOut: async ({ request }) => {
		await getAuth().api.signOut({ headers: request.headers });
		redirect(303, signInPath);
	},
	invite: async ({ request, locals }) => {
		const actor = requireActor(locals);
		const parsed = await parseForm(request, inviteSchema);
		if (!parsed.ok) {
			return fail(400, { errors: parsed.errors, values: parsed.values });
		}
		try {
			const result = await getInvites().invite(actor, parsed.data);
			return {
				email: result.email,
				created: result.created,
				address: result.invite.email,
				...(result.email === 'failed' && {
					values: { email: result.invite.email, role: result.invite.role }
				})
			};
		} catch (error) {
			if (error instanceof MemberError) {
				return fail(statusOf[error.code], { message: error.message, values: parsed.data });
			}
			throw error;
		}
	}
} satisfies Actions;
