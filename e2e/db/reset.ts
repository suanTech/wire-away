import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { e2eDatabaseUrl } from '../env.ts';
import { assertE2eDatabaseUrl, maintenanceUrl } from './guard.ts';

const migrationsFolder = path.resolve(import.meta.dirname, '../../drizzle');

export async function resetDatabase(url: string) {
	assertE2eDatabaseUrl(url);
	const maintenance = postgres(maintenanceUrl(url), { max: 1 });
	try {
		await maintenance.unsafe('drop database if exists wireaway_e2e with (force)');
		await maintenance.unsafe('create database wireaway_e2e');
	} finally {
		await maintenance.end();
	}
	const client = postgres(url, { max: 1 });
	try {
		await migrate(drizzle({ client }), { migrationsFolder });
	} finally {
		await client.end();
	}
}

if (import.meta.main) {
	await resetDatabase(e2eDatabaseUrl);
	process.stdout.write('e2e database reset\n');
}
