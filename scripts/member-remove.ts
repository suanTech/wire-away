import { z } from 'zod';
import { createDb } from '#lib/server/db/client.ts';
import { createInviteService } from '#lib/server/invites/service.ts';
import { createInviteStore } from '#lib/server/invites/store.ts';
import { createWorkshopService } from '#lib/server/workshops/service.ts';
import { createWorkshopStore } from '#lib/server/workshops/store.ts';

const args = z.tuple([z.string().trim().min(1), z.string().trim().pipe(z.email())]);

const parsed = args.safeParse(process.argv.slice(2));
if (!parsed.success) {
	console.error('Usage: pnpm member:remove <workshop name or id> <email>');
	console.error(z.prettifyError(parsed.error));
	process.exit(1);
}
const [workshopRef, email] = parsed.data;

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set');
	process.exit(1);
}

const { db, close } = createDb(url);
try {
	const workshop = await createWorkshopService(createWorkshopStore(db)).find(workshopRef);
	const result = await createInviteService(createInviteStore(db)).removeMemberByEmail(
		workshop.id,
		email
	);
	console.log(`Removed ${email} from "${workshop.name}"`);
	if (result.released) {
		console.log('That was their last workshop, so their sessions and Google account were revoked');
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
} finally {
	await close();
}
