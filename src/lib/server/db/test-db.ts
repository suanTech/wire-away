import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js';
import { migrate as migratePg } from 'drizzle-orm/postgres-js/migrator';
import { getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import type { Db } from './client';
import * as schema from './schema';

const migrationsFolder = path.resolve(process.cwd(), 'drizzle');

type Journal = { entries: { tag: string }[] };

function truncatedMigrations(upTo: string) {
	const journal = JSON.parse(
		fs.readFileSync(path.join(migrationsFolder, 'meta', '_journal.json'), 'utf8')
	) as Journal;
	const last = journal.entries.findIndex((entry) => entry.tag === upTo);
	if (last === -1) {
		throw new Error(`Unknown migration ${upTo}`);
	}
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'wire-away-migrations-'));
	fs.mkdirSync(path.join(folder, 'meta'));
	const kept = journal.entries.slice(0, last + 1);
	fs.writeFileSync(
		path.join(folder, 'meta', '_journal.json'),
		JSON.stringify({ ...journal, entries: kept })
	);
	for (const entry of kept) {
		fs.copyFileSync(
			path.join(migrationsFolder, `${entry.tag}.sql`),
			path.join(folder, `${entry.tag}.sql`)
		);
	}
	return folder;
}

function truncateAll() {
	const names: string[] = [];
	for (const value of Object.values(schema)) {
		if (is(value, PgTable)) {
			names.push(`"${getTableName(value)}"`);
		}
	}
	return sql.raw(`truncate ${names.join(', ')} restart identity cascade`);
}

export async function openTestDb(options: { upTo?: string } = {}) {
	const client = new PGlite();
	const db = drizzle({ client, schema });
	const folder = options.upTo ? truncatedMigrations(options.upTo) : migrationsFolder;
	try {
		await migrate(db, { migrationsFolder: folder });
	} finally {
		if (folder !== migrationsFolder) {
			fs.rmSync(folder, { recursive: true, force: true });
		}
	}
	return {
		db: db as unknown as Db,
		migrateRest: () => migrate(db, { migrationsFolder }),
		reset: async () => {
			await db.execute(truncateAll());
		},
		close: () => client.close()
	};
}

function assertSafeUrl(url: string, ci: boolean) {
	const { hostname, port } = new URL(url);
	const local = hostname === '127.0.0.1' && port === '54329';
	const hosted = ci && hostname === 'localhost' && port === '5432';
	if (!local && !hosted) {
		throw new Error('Refusing to run against a database other than the docker test database');
	}
}

export async function openPgTestDb(url: string, ci = false) {
	assertSafeUrl(url, ci);
	const client = postgres(url, { max: 10 });
	const db = drizzlePg({ client, schema });
	await migratePg(db, { migrationsFolder });
	return {
		db: db as unknown as Db,
		reset: async () => {
			await db.execute(truncateAll());
		},
		close: () => client.end()
	};
}

export function one<T>(rows: T[]): T {
	const [first] = rows;
	if (first === undefined) {
		throw new Error('Expected at least one row');
	}
	return first;
}
