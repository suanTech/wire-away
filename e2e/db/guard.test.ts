import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '#lib/server/db/client.ts';
import * as schema from '#lib/server/db/schema.ts';
import { e2eDatabaseUrl } from '../env.ts';
import { assertE2eDatabaseUrl, assertFakeEmail, maintenanceUrl } from './guard.ts';
import { resetDatabase } from './reset.ts';
import { openSeedDb, seedInvite, seedMember, seedSession, seedWorkshop } from './seed.ts';

const real = 'gmail.com';
const lookalike = 'example.test.evil.com';
const dotCom = 'com';
const fakeDomain = 'example.test';
const credentials = 'wireaway:wireaway';

const refusedUrls = [
	'postgres://wireaway:wireaway@127.0.0.1:5432/wireaway_e2e',
	'postgres://wireaway:wireaway@127.0.0.1:54329/wireaway',
	'postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_test',
	'postgres://wireaway:wireaway@127.0.0.1:54329/postgres',
	'postgres://wireaway:wireaway@localhost:54329/wireaway_e2e',
	`postgres://${credentials}@db.${real}:54329/wireaway_e2e`,
	'postgres://other:wireaway@127.0.0.1:54329/wireaway_e2e',
	'postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_e2e?sslmode=disable',
	'postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_e2e2',
	' postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_e2e',
	''
];

describe('assertE2eDatabaseUrl', () => {
	it('accepts only the e2e database url', () => {
		expect(assertE2eDatabaseUrl(e2eDatabaseUrl)).toBe(e2eDatabaseUrl);
	});

	it.each(refusedUrls)('refuses %j', (url) => {
		expect(() => assertE2eDatabaseUrl(url)).toThrow('other than the e2e database');
	});

	it('points the maintenance url at the postgres database on the same server', () => {
		const parsed = new URL(maintenanceUrl(e2eDatabaseUrl));
		expect([parsed.hostname, parsed.port, parsed.pathname]).toStrictEqual([
			'127.0.0.1',
			'54329',
			'/postgres'
		]);
	});

	it('refuses to derive a maintenance url from another database', () => {
		expect(() => maintenanceUrl(refusedUrls[0] ?? '')).toThrow('other than the e2e database');
	});

	it.each(refusedUrls)('keeps reset away from %j', async (url) => {
		await expect(resetDatabase(url)).rejects.toThrow('other than the e2e database');
	});

	it.each(refusedUrls)('keeps the seed connection away from %j', (url) => {
		expect(() => openSeedDb(url)).toThrow('other than the e2e database');
	});
});

describe('assertFakeEmail', () => {
	it('accepts example.test addresses and lower-cases them', () => {
		expect(assertFakeEmail('Ada.Person+1@Example.Test')).toBe('ada.person+1@example.test');
	});

	it.each([
		`someone@${real}`,
		`someone@example.${dotCom}`,
		`someone@${lookalike}`,
		`someone@mail.${fakeDomain}`,
		`someone@not${fakeDomain}`,
		`someone@example.test@${real}`,
		`someone@${real}@example.test`,
		'someone@example.test ',
		'@example.test',
		'example.test',
		''
	])('refuses %j', (email) => {
		expect(() => assertFakeEmail(email)).toThrow('outside @example.test');
	});
});

describe('seeding', () => {
	let client: PGlite;
	let db: Db;

	beforeAll(async () => {
		client = new PGlite();
		const pglite = drizzle({ client, schema });
		await migrate(pglite, { migrationsFolder: path.resolve(process.cwd(), 'drizzle') });
		db = pglite;
	});

	afterAll(async () => {
		await client.close();
	});

	it('seeds a workshop with an approver, a reviewer and a pending invite, all fake', async () => {
		const seeded = await seedWorkshop(db);
		const addresses = [seeded.approver.email, seeded.reviewer.email, seeded.invite.email];
		expect(addresses.every((address) => address.endsWith('@example.test'))).toBe(true);
		expect(new Set(addresses).size).toBe(3);
		expect([seeded.approver.role, seeded.reviewer.role, seeded.invite.role]).toStrictEqual([
			'approver',
			'reviewer',
			'reviewer'
		]);
	});

	it('seeds independent workshops', async () => {
		const first = await seedWorkshop(db);
		const second = await seedWorkshop(db);
		expect(second.workshop.name).not.toBe(first.workshop.name);
		expect(second.approver.email).not.toBe(first.approver.email);
	});

	it('gives the second cast different names from the first', async () => {
		const first = await seedWorkshop(db);
		const second = await seedWorkshop(db, { cast: 'second' });
		const names = [
			first.approver.name,
			first.reviewer.name,
			second.approver.name,
			second.reviewer.name
		];
		expect(new Set(names).size).toBe(4);
	});

	it('seeds a long name and address on request', async () => {
		const plain = await seedWorkshop(db);
		const long = await seedWorkshop(db, { longNames: true });
		expect(long.approver.name.length).toBeGreaterThanOrEqual(60);
		expect(long.approver.email.length).toBeGreaterThan(plain.approver.email.length);
	});

	it('refuses a real-looking member address without writing anything', async () => {
		const { workshop } = await seedWorkshop(db);
		await expect(
			seedMember(db, {
				workshopId: workshop.id,
				name: 'Real Person',
				email: `real.person@${real}`,
				role: 'reviewer'
			})
		).rejects.toThrow('outside @example.test');
		const users = await db.select().from(schema.users);
		expect(users.some((user) => user.email === `real.person@${real}`)).toBe(false);
	});

	it('refuses a real-looking invite address', async () => {
		const { workshop } = await seedWorkshop(db);
		await expect(
			seedInvite(db, { workshopId: workshop.id, email: `real.person@${real}`, role: 'reviewer' })
		).rejects.toThrow('outside @example.test');
	});

	it('opens a session that expires in about an hour', async () => {
		const seeded = await seedWorkshop(db);
		const token = await seedSession(db, seeded.approver.id);
		const rows = await db.select().from(schema.sessions);
		const row = rows.find((candidate) => candidate.token === token);
		expect(token).toMatch(/^[0-9a-f]{32}$/);
		expect(row?.userId).toBe(seeded.approver.id);
		const minutes = ((row?.expiresAt.getTime() ?? 0) - Date.now()) / 60_000;
		expect(minutes).toBeGreaterThan(55);
		expect(minutes).toBeLessThanOrEqual(60);
	});

	it('refuses a session for an unknown user', async () => {
		await expect(seedSession(db, '00000000-0000-4000-8000-000000000000')).rejects.toThrow(
			'unknown user'
		);
	});
});
