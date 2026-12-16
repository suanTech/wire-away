import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import path from 'node:path';
import type { Db } from './client';
import * as schema from './schema';

export async function openTestDb() {
	const client = new PGlite();
	const db = drizzle({ client, schema });
	const fromEnv = process.env.WA_MIGRATIONS_DIR;
	const migrationsFolder = fromEnv ? fromEnv : path.resolve(process.cwd(), 'drizzle');
	await migrate(db, { migrationsFolder });
	return { db: db as unknown as Db, close: () => client.close() };
}
