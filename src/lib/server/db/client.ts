import { drizzle } from 'drizzle-orm/postgres-js';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import * as schema from './schema.ts';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export function createDb(url: string) {
	const client = postgres(url);
	const db = drizzle({ client, schema });
	return { db, close: () => client.end() };
}
