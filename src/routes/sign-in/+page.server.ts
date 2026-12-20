import { redirect } from '@sveltejs/kit';
import { getAuth } from '#lib/server/auth/index.ts';
import type { Actions, PageServerLoad } from './$types';

const refusedCodes = new Set([
	'unable_to_create_user',
	'unable_to_create_session',
	'unable_to_link_account',
	'account_not_linked'
]);

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) {
		redirect(303, '/');
	}
	const code = url.searchParams.get('error');
	if (code === null) {
		return { problem: null };
	}
	return { problem: refusedCodes.has(code) ? ('no-access' as const) : ('retry' as const) };
};

export const actions = {
	default: async () => {
		const { url } = await getAuth().api.signInSocial({
			body: { provider: 'google', callbackURL: '/', errorCallbackURL: '/sign-in' }
		});
		if (!url) {
			throw new Error('Google sign-in did not return a redirect URL');
		}
		redirect(303, url, { external: ['https://accounts.google.com'] });
	}
} satisfies Actions;
