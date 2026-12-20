import {
	BETTER_AUTH_SECRET,
	BETTER_AUTH_URL,
	GOOGLE_CLIENT_ID,
	GOOGLE_CLIENT_SECRET
} from '$app/env/private';
import { getRequestEvent } from '$app/server';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { getDb } from '#lib/server/db/index.ts';
import { createInviteService } from '#lib/server/invites/service.ts';
import { createInviteStore } from '#lib/server/invites/store.ts';
import { createAuth, type Auth, type AuthConfig } from './auth';
import { createGuard } from './guard';

function required(name: string, value: string | undefined) {
	if (!value) {
		throw new Error(`${name} is not set`);
	}
	return value;
}

function readConfig(): AuthConfig {
	return {
		secret: required('BETTER_AUTH_SECRET', BETTER_AUTH_SECRET),
		baseURL: required('BETTER_AUTH_URL', BETTER_AUTH_URL),
		googleClientId: required('GOOGLE_CLIENT_ID', GOOGLE_CLIENT_ID),
		googleClientSecret: required('GOOGLE_CLIENT_SECRET', GOOGLE_CLIENT_SECRET)
	};
}

let current: Auth | undefined;

function getInvites() {
	return createInviteService(createInviteStore(getDb()));
}

export function getAuth() {
	current ??= createAuth(getDb(), readConfig(), getInvites(), {
		plugins: [sveltekitCookies(getRequestEvent)]
	});
	return current;
}

export const guard = createGuard({
	handleAuthRequest: (request) => getAuth().handler(request),
	getSession: (headers) => getAuth().api.getSession({ headers }),
	hasAccess: (userId) => getInvites().hasAccess(userId),
	revokeSessions: (userId) => getInvites().revokeSessions(userId)
});

export { signInPath } from './guard';
