import { redirect } from '@sveltejs/kit';
import { getAuth } from '#lib/server/auth/index.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) {
		redirect(303, '/');
	}
	return { failed: url.searchParams.has('error') };
};

export const actions: Actions = {
	default: async () => {
		const { url } = await getAuth().api.signInSocial({
			body: { provider: 'google', callbackURL: '/', errorCallbackURL: '/sign-in' }
		});
		if (!url) {
			throw new Error('Google sign-in did not return a redirect URL');
		}
		redirect(303, url, { external: ['https://accounts.google.com'] });
	}
};
