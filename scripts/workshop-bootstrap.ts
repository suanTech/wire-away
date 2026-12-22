import { bootstrap } from '#lib/server/cli.ts';

const outcome = await bootstrap(process.argv.slice(2), {
	databaseUrl: process.env.DATABASE_URL,
	baseUrl: process.env.BETTER_AUTH_URL,
	resendApiKey: process.env.RESEND_API_KEY || undefined,
	mailFrom: process.env.MAIL_FROM || undefined,
	production: process.env.NODE_ENV === 'production'
});
for (const line of outcome.lines) {
	console.log(line);
}
process.exitCode = outcome.ok ? 0 : 1;
