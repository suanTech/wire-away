import { eq } from 'drizzle-orm';
import type { Db } from '#lib/server/db/client.ts';
import { workshops } from '#lib/server/db/schema.ts';

export function createWorkshopStore(db: Db) {
	return {
		findById: (id: string) => db.select().from(workshops).where(eq(workshops.id, id)),
		findByName: (name: string) => db.select().from(workshops).where(eq(workshops.name, name)),
		insert: async (name: string) => {
			const [workshop] = await db.insert(workshops).values({ name }).returning();
			return workshop;
		}
	};
}

export type WorkshopStore = ReturnType<typeof createWorkshopStore>;
