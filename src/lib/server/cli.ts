import { z } from 'zod';
import { runBootstrap } from './bootstrap.ts';
import { createDb } from './db/client.ts';
import { emailSchema } from './forms.ts';
import { createInviteService } from './invites/service.ts';
import { createInviteStore } from './invites/store.ts';
import { log } from './log.ts';
import { createMailer } from './mail/factory.ts';
import { createWorkshopService } from './workshops/service.ts';
import { createWorkshopStore } from './workshops/store.ts';

export type CliEnv = {
	databaseUrl: string | undefined;
	baseUrl: string | undefined;
	resendApiKey: string | undefined;
	mailFrom: string | undefined;
	production: boolean;
};

type Outcome = { ok: boolean; lines: string[] };

const usage = 'Usage: pnpm workshop:bootstrap <workshop name or id> <email>';
const argsSchema = z.tuple([z.string().trim().min(1), emailSchema]);

export async function bootstrap(argv: string[], env: CliEnv): Promise<Outcome> {
	const parsed = argsSchema.safeParse(argv);
	if (!parsed.success) {
		return { ok: false, lines: [usage, z.prettifyError(parsed.error)] };
	}
	if (!env.databaseUrl) {
		return { ok: false, lines: ['DATABASE_URL is not set'] };
	}
	if (!env.baseUrl) {
		return { ok: false, lines: ['BETTER_AUTH_URL is not set'] };
	}
	const [workshopRef, email] = parsed.data;
	const { db, close } = createDb(env.databaseUrl);
	try {
		const mailer = createMailer({
			apiKey: env.resendApiKey,
			from: env.mailFrom,
			production: env.production
		});
		return await runBootstrap(
			{
				workshops: createWorkshopService(createWorkshopStore(db)),
				invites: createInviteService(createInviteStore(db), {
					mailer,
					signInUrl: `${env.baseUrl.replace(/\/+$/, '')}/sign-in`,
					log
				})
			},
			workshopRef,
			email
		);
	} finally {
		await close();
	}
}
