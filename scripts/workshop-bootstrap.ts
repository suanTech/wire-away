import { z } from 'zod';
import { runBootstrap } from '#lib/server/bootstrap.ts';
import { createDb } from '#lib/server/db/client.ts';
import { createInviteService } from '#lib/server/invites/service.ts';
import { createInviteStore } from '#lib/server/invites/store.ts';
import { log } from '#lib/server/log.ts';
import { createMailer } from '#lib/server/mail/factory.ts';
import { createWorkshopService } from '#lib/server/workshops/service.ts';
import { createWorkshopStore } from '#lib/server/workshops/store.ts';

const args = z.tuple([z.string().trim().min(1), z.string().trim().pipe(z.email())]);

const parsed = args.safeParse(process.argv.slice(2));
if (!parsed.success) {
	console.error('Usage: pnpm workshop:bootstrap <workshop name or id> <email>');
	console.error(z.prettifyError(parsed.error));
	process.exit(1);
}
const [workshopRef, email] = parsed.data;

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set');
	process.exit(1);
}
const baseUrl = process.env.BETTER_AUTH_URL;
if (!baseUrl) {
	console.error('BETTER_AUTH_URL is not set');
	process.exit(1);
}

const { db, close } = createDb(url);
try {
	const mailer = createMailer({
		apiKey: process.env.RESEND_API_KEY || undefined,
		from: process.env.MAIL_FROM || undefined,
		production: process.env.NODE_ENV === 'production'
	});
	const outcome = await runBootstrap(
		{
			workshops: createWorkshopService(createWorkshopStore(db)),
			invites: createInviteService(createInviteStore(db), {
				mailer,
				signInUrl: `${baseUrl.replace(/\/+$/, '')}/sign-in`,
				log
			})
		},
		workshopRef,
		email
	);
	for (const line of outcome.lines) {
		console.log(line);
	}
	process.exitCode = outcome.ok ? 0 : 1;
} finally {
	await close();
}
