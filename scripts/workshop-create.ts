import { z } from 'zod';
import { createDb } from '#lib/server/db/client.ts';
import { createWorkshopService } from '#lib/server/workshops/service.ts';
import { createWorkshopStore } from '#lib/server/workshops/store.ts';

const parsed = z.tuple([z.string().trim().min(1)]).safeParse(process.argv.slice(2));
if (!parsed.success) {
	console.error('Usage: pnpm workshop:create <name>');
	process.exit(1);
}
const [name] = parsed.data;

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set');
	process.exit(1);
}

const { db, close } = createDb(url);
try {
	const workshop = await createWorkshopService(createWorkshopStore(db)).create(name);
	console.log(`Created workshop "${workshop.name}" (${workshop.id})`);
	console.log(`Next: pnpm invite "${workshop.name}" <email> <reviewer|approver>`);
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
} finally {
	await close();
}
