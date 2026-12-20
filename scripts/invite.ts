import { z } from 'zod';
import { createDb } from '#lib/server/db/client.ts';
import { createInviteService } from '#lib/server/invites/service.ts';
import { createInviteStore } from '#lib/server/invites/store.ts';
import { createWorkshopService } from '#lib/server/workshops/service.ts';
import { createWorkshopStore } from '#lib/server/workshops/store.ts';

const args = z.tuple([
	z.string().trim().min(1),
	z.string().trim().pipe(z.email()),
	z.enum(['reviewer', 'approver'])
]);

const parsed = args.safeParse(process.argv.slice(2));
if (!parsed.success) {
	console.error('Usage: pnpm invite <workshop name or id> <email> <reviewer|approver>');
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
	const workshop = await createWorkshopService(createWorkshopStore(db)).find(workshopRef);
	const invite = await createInviteService(createInviteStore(db)).invite({
		workshopId: workshop.id,
		email,
		role
	});
	console.log(`Invited ${invite.email} to "${workshop.name}" as ${invite.role}`);
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
} finally {
	await close();
}
