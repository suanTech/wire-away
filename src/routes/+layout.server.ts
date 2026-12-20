import { requireActor, type Actor } from '#lib/server/auth/actor.ts';
import { getInvites } from '#lib/server/invites/index.ts';
import { MemberError } from '#lib/server/invites/service.ts';
import type { People } from '#lib/people/types.ts';
import type { LayoutServerLoad } from './$types';

const sheets = ['account', 'people'] as const;

async function loadPeople(actor: Actor): Promise<People> {
	try {
		const result = await getInvites().membersOf(actor);
		return {
			state: 'ready',
			workshopName: result.workshop.name,
			role: result.role,
			members: result.members.map(({ name, email, role }) => ({ name, email, role })),
			pending: result.pending.map(({ email, role, createdAt }) => ({
				email,
				role,
				invited: createdAt.toISOString().slice(0, 10)
			}))
		};
	} catch (error) {
		if (error instanceof MemberError && error.code === 'no_workshop') {
			return { state: 'none' };
		}
		if (error instanceof MemberError && error.code === 'many_workshops') {
			return { state: 'many' };
		}
		throw error;
	}
}

export const load: LayoutServerLoad = async ({ locals, url }) => {
	const user = locals.user && { name: locals.user.name, email: locals.user.email };
	const requested = url.searchParams.get('sheet');
	const sheet = sheets.find((name) => name === requested);
	if (!user || sheet === undefined) {
		return { user, people: null };
	}
	return { user, people: await loadPeople(requireActor(locals)) };
};
