import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import * as s from './schema';
import { openTestDb } from './test-db';

const lastBeforeBackfill = '0004_pending_invites_unique';

describe('migration 0005 backfill', () => {
	let close: (() => Promise<void>) | undefined;

	afterEach(async () => {
		await close?.();
		close = undefined;
	});

	async function openAt0004() {
		const opened = await openTestDb({ upTo: lastBeforeBackfill });
		close = opened.close;
		return opened;
	}

	async function seed(db: Awaited<ReturnType<typeof openAt0004>>['db']) {
		await db.execute(
			sql`insert into workshops (id, name) values ('00000000-0000-4000-8000-0000000000a1', 'Shop')`
		);
		await db.execute(sql`insert into users (id, email, name, email_verified) values
			('00000000-0000-4000-8000-0000000000b1', 'Member@Example.com', 'Member', false),
			('00000000-0000-4000-8000-0000000000b2', 'Loose@Example.com', 'Loose', false)`);
		await db.execute(sql`insert into memberships (user_id, workshop_id, role)
			values ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'reviewer')`);
	}

	it('lower-cases stored user emails', async () => {
		const { db, migrateRest } = await openAt0004();
		await seed(db);

		await migrateRest();

		const rows = await db.select({ email: s.users.email }).from(s.users);
		expect(rows.map((row) => row.email).toSorted()).toStrictEqual([
			'loose@example.com',
			'member@example.com'
		]);
	});

	it('marks users with a membership as verified and leaves the rest alone', async () => {
		const { db, migrateRest } = await openAt0004();
		await seed(db);

		await migrateRest();

		const rows = await db
			.select({ email: s.users.email, verified: s.users.emailVerified })
			.from(s.users);
		expect(rows.toSorted((a, b) => a.email.localeCompare(b.email))).toStrictEqual([
			{ email: 'loose@example.com', verified: false },
			{ email: 'member@example.com', verified: true }
		]);
	});
});

describe('migration 0007 unique workshop names', () => {
	let close: (() => Promise<void>) | undefined;

	afterEach(async () => {
		await close?.();
		close = undefined;
	});

	async function openAt0006() {
		const opened = await openTestDb({ upTo: '0006_one_account_per_user' });
		close = opened.close;
		return opened;
	}

	it('migrates when workshop names differ', async () => {
		const { db, migrateRest } = await openAt0006();
		await db.execute(sql`insert into workshops (name) values ('One'), ('Two')`);

		await migrateRest();

		expect(await db.select().from(s.workshops)).toHaveLength(2);
	});

	it('refuses to migrate while two workshops share a name ignoring case and padding', async () => {
		const { db, migrateRest } = await openAt0006();
		await db.execute(sql`insert into workshops (name) values ('Twin'), (' twin ')`);

		await expect(migrateRest()).rejects.toThrow(/Workshops with the same name exist/);
		expect(await db.select().from(s.workshops)).toHaveLength(2);
	});

	it('then forbids a second workshop with the same normalised name', async () => {
		const { db, migrateRest } = await openAt0006();
		await migrateRest();
		await db.insert(s.workshops).values({ name: 'Acme' });

		await expect(db.insert(s.workshops).values({ name: ' ACME ' })).rejects.toThrow(
			/workshops_name_normalized_key|Failed query/
		);
	});
});
