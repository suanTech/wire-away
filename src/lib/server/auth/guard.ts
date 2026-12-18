import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import type { Session, User } from 'better-auth';

export type GuardDeps = {
	handleAuthRequest: (request: Request) => Promise<Response>;
	getSession: (headers: Headers) => Promise<{ user: User; session: Session } | null>;
	hasAccess: (userId: string) => Promise<boolean>;
	revokeSessions: (userId: string) => Promise<unknown>;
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
		const session = await deps.getSession(event.request.headers);
		const found = session && (await deps.hasAccess(session.user.id)) ? session : null;
		if (session && !found) {
			await deps.revokeSessions(session.user.id);
		}
		event.locals.user = found?.user ?? null;
		event.locals.session = found?.session ?? null;
		if (!found && event.url.pathname !== signInPath) {
			redirect(303, signInPath);
		}
		return resolve(event);
	};
}
