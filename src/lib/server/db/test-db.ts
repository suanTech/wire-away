import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import path from 'node:path';
import type { Db } from './client';
import * as schema from './schema';

export async function openTestDb() {
	const client = new PGlite();
	const db = drizzle({ client, schema });
	await migrate(db, { migrationsFolder: path.resolve(process.cwd(), 'drizzle') });
	const names: string[] = [];
	for (const value of Object.values(schema)) {
		if (is(value, PgTable)) {
			names.push(`"${getTableName(value)}"`);
		}
	}
	const tables = names.join(', ');
	return {
		db: db as unknown as Db,
		reset: async () => {
			await db.execute(sql.raw(`truncate ${tables} restart identity cascade`));
		},
		close: () => client.close()
	};
}

export function one<T>(rows: T[]): T {
	const [first] = rows;
	if (first === undefined) {
		throw new Error('Expected at least one row');
	}
	return first;
}
