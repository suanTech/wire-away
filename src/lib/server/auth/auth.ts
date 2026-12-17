import { betterAuth, type BetterAuthPlugin } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { Db } from '#lib/server/db/client.ts';
import { acceptPendingInvites, hasPendingInvite, mayHoldSession } from '#lib/server/db/invites.ts';
import { accounts, sessions, users, verifications } from '#lib/server/db/schema.ts';

export type AuthConfig = {
	secret: string;
	baseURL: string;
	googleClientId: string;
	googleClientSecret: string;
};

export function createAuth(db: Db, config: AuthConfig, plugins: BetterAuthPlugin[] = []) {
	return betterAuth({
		secret: config.secret,
		baseURL: config.baseURL,
		database: drizzleAdapter(db, {
			provider: 'pg',
			schema: { users, sessions, accounts, verifications }
		}),
		user: { modelName: 'users' },
		session: { modelName: 'sessions' },
		account: { modelName: 'accounts' },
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
					before: async (user) => user.emailVerified && (await hasPendingInvite(db, user.email)),
					after: async (user) => {
						await acceptPendingInvites(db, user.id);
					}
				}
			},
			session: {
				create: {
					before: async (session) => mayHoldSession(db, session.userId),
					after: async (session) => {
						await acceptPendingInvites(db, session.userId);
					}
				}
			}
		},
		plugins
	});
}

export type Auth = ReturnType<typeof createAuth>;
