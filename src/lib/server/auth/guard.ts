import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import type { Session, User } from 'better-auth';

export type GuardDeps = {
	handleAuthRequest: (request: Request) => Promise<Response>;
	getSession: (headers: Headers) => Promise<{ user: User; session: Session } | null>;
};

export const signInPath = '/sign-in';
const authBasePath = '/api/auth';

function isAuthRequest(pathname: string) {
	return pathname === authBasePath || pathname.startsWith(`${authBasePath}/`);
}

export function createGuard(deps: GuardDeps): Handle {
	return async ({ event, resolve }) => {
		if (isAuthRequest(event.url.pathname)) {
			return deps.handleAuthRequest(event.request);
		}
		const found = await deps.getSession(event.request.headers);
		event.locals.user = found?.user ?? null;
		event.locals.session = found?.session ?? null;
		if (!found && event.url.pathname !== signInPath) {
			redirect(303, signInPath);
		}
		return resolve(event);
	};
}
