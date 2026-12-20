import { vi } from 'vitest';
import type { Mail, Mailer } from '#lib/server/mail/port.ts';
import type { InviteDeps, Log } from './service.ts';

export const testSignInUrl = 'https://app.example.com/sign-in';

export function testDeps() {
	const sent: Mail[] = [];
	const send = vi.fn<Mailer['send']>((mail) => {
		sent.push(mail);
		return Promise.resolve();
	});
	const log = vi.fn<Log>();
	const deps: InviteDeps = { mailer: { send }, signInUrl: testSignInUrl, log };
	return { deps, sent, send, log };
}
