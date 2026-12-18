import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import type { Session, User } from 'better-auth';

export type GuardDeps = {
	handleAuthRequest: (request: Request) => Promise<Response>;
	getSession: (headers: Headers) => Promise<Found | null>;
	hasAccess: (userId: string) => Promise<boolean>;
	revokeSessions: (userId: string) => Promise<unknown>;
};

export const signInPath = '/sign-in';
const authBasePath = '/api/auth';

function isAuthRequest(pathname: string) {
	return pathname === authBasePath || pathname.startsWith(`${authBasePath}/`);
}

const openAuthPaths = [`${authBasePath}/sign-in`, `${authBasePath}/callback`];

function isOpenAuthRequest(pathname: string) {
	return openAuthPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

type Found = { user: User; session: Session };

async function revokeIfLost(deps: GuardDeps, session: Found | null) {
	if (!session || (await deps.hasAccess(session.user.id))) {
		return session;
	}
	await deps.revokeSessions(session.user.id);
	return null;
}

export function createGuard(deps: GuardDeps): Handle {
	return async ({ event, resolve }) => {
		const { pathname } = event.url;
		if (isAuthRequest(pathname)) {
			if (!isOpenAuthRequest(pathname)) {
				const session = await deps.getSession(event.request.headers);
				if (session && !(await revokeIfLost(deps, session))) {
					return new Response(null, { status: 401 });
				}
			}
			return deps.handleAuthRequest(event.request);
		}
		const found = await revokeIfLost(deps, await deps.getSession(event.request.headers));
		event.locals.user = found?.user ?? null;
		event.locals.session = found?.session ?? null;
		if (!found && pathname !== signInPath) {
			redirect(303, signInPath);
		}
		return resolve(event);
	};
}
