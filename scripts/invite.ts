import { z } from 'zod';
import { createDb } from '../src/lib/server/db/client.ts';
import { createInvite, findOrCreateWorkshop } from '../src/lib/server/db/invites.ts';

const usage = 'Usage: pnpm invite <workshop name or id> <email> <reviewer|approver>';

const args = z.tuple([
	z.string().trim().min(1),
	z.string().trim().pipe(z.email()),
	z.enum(['reviewer', 'approver'])
]);

const parsed = args.safeParse(process.argv.slice(2));
if (!parsed.success) {
	console.error(usage);
	console.error(z.prettifyError(parsed.error));
	process.exit(1);
}
const [workshopRef, email, role] = parsed.data;

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set');
	process.exit(1);
}

const { db, close } = createDb(url);
try {
	const { workshop, created } = await findOrCreateWorkshop(db, workshopRef);
	if (created) {
		console.log(`Created workshop "${workshop.name}" (${workshop.id})`);
	}
	const invite = await createInvite(db, { workshopId: workshop.id, email, role });
	console.log(`Invited ${invite.email} to "${workshop.name}" as ${invite.role}`);
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
} finally {
	await close();
}
