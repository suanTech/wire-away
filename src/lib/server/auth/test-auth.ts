import { createHmac } from 'node:crypto';
import { handleOAuthUserInfo } from 'better-auth/oauth2';
import type { InviteService } from '#lib/server/invites/service.ts';
import { createAuth } from './auth';

type Db = Parameters<typeof createAuth>[0];

type Context = Parameters<typeof handleOAuthUserInfo>[0];

const secret = 'test-secret-that-is-at-least-32-characters';

export function createTestAuth(
	db: Db,
	invites: InviteService,
	extras: Parameters<typeof createAuth>[3] = {}
) {
	const auth = createAuth(
		db,
		{
			secret,
			baseURL: 'http://localhost:5173',
			googleClientId: 'test-client-id',
			googleClientSecret: 'test-client-secret'
		},
		invites,
		extras
	);

	async function signInWithGoogle(
		email: string,
		options: { sub?: string; verified?: boolean } = {}
	) {
		const context = await auth.$context;
		const sub = options.sub ?? `google-${email.toLowerCase()}`;
		const google = context.socialProviders.find((provider) => provider.id === 'google');
		return handleOAuthUserInfo({ context } as unknown as Context, {
			overrideUserInfo: Boolean(google?.options?.overrideUserInfoOnSignIn),
			userInfo: {
				id: sub,
				email,
				name: 'Test Person',
				emailVerified: options.verified ?? true,
				image: null
			},
			account: { providerId: 'google', accountId: sub }
		});
	}

	async function sessionHeaders(token: string) {
		const context = await auth.$context;
		const signature = createHmac('sha256', secret).update(token).digest('base64');
		const value = encodeURIComponent(`${token}.${signature}`);
		return new Headers({ cookie: `${context.authCookies.sessionToken.name}=${value}` });
	}

	return { auth, signInWithGoogle, sessionHeaders };
}
