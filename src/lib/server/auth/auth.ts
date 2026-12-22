import { betterAuth, type BetterAuthPlugin } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { Db } from '#lib/server/db/client.ts';
import { accounts, sessions, users, verifications } from '#lib/server/db/schema.ts';
import type { InviteService, Log } from '#lib/server/invites/service.ts';
import { authLogger, log } from '#lib/server/log.ts';

export type AuthConfig = {
	secret: string;
	baseURL: string;
	googleClientId: string;
	googleClientSecret: string;
};

export function createAuth(
	db: Db,
	config: AuthConfig,
	invites: InviteService,
	extras: { plugins?: BetterAuthPlugin[]; transaction?: boolean; log?: Log } = {}
) {
	return betterAuth({
		secret: config.secret,
		logger: { level: 'warn', log: authLogger(extras.log ?? log) },
		baseURL: config.baseURL,
		database: drizzleAdapter(db, {
			provider: 'pg',
			transaction: extras.transaction ?? true,
			schema: { users, sessions, accounts, verifications }
		}),
		user: { modelName: 'users' },
		session: { modelName: 'sessions' },
		account: {
			modelName: 'accounts',
			accountLinking: { trustedProviders: [] }
		},
		verification: { modelName: 'verifications' },
		advanced: { database: { generateId: 'uuid' } },
		onAPIError: { errorURL: new URL('/sign-in', config.baseURL).href },
		emailAndPassword: { enabled: false },
		socialProviders: {
			google: {
				clientId: config.googleClientId,
				clientSecret: config.googleClientSecret,
				prompt: 'select_account'
			}
		},
		databaseHooks: {
			user: {
				create: {
					before: (user) => invites.mayCreateUser(user)
				}
			},
			account: {
				create: {
					before: async (account) => invites.mayBindAccount(account.userId)
				}
			},
			session: {
				create: {
					before: (session) => invites.hasAccess(session.userId),
					after: async (session) => {
						try {
							await invites.acceptOnSignIn(session.userId);
						} finally {
							await invites.settleSession(session.userId);
						}
					}
				}
			}
		},
		plugins: extras.plugins ?? []
	});
}

export type Auth = ReturnType<typeof createAuth>;
