import { redirect } from '@sveltejs/kit';
import { getAuth, signInPath } from '#lib/server/auth/index.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	signOut: async ({ request }) => {
		await getAuth().api.signOut({ headers: request.headers });
		redirect(303, signInPath);
	}
};
