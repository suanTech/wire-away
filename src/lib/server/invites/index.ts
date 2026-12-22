import { BETTER_AUTH_URL } from '$app/env/private';
import { signInPath } from '#lib/server/auth/guard.ts';
import { getDb } from '#lib/server/db/index.ts';
import { log } from '#lib/server/log.ts';
import { getMailer } from '#lib/server/mail/index.ts';
import { createInviteService, type InviteService } from './service.ts';
import { createInviteStore } from './store.ts';

function signInUrl() {
	if (!BETTER_AUTH_URL) {
		throw new Error('BETTER_AUTH_URL is not set');
	}
	return `${BETTER_AUTH_URL.replace(/\/+$/, '')}${signInPath}`;
}

let current: InviteService | undefined;

export function getInvites() {
	current ??= createInviteService(createInviteStore(getDb()), {
		mailer: getMailer(),
		signInUrl: signInUrl(),
		log
	});
	return current;
}
