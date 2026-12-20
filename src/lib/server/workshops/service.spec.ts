import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one, openTestDb } from '#lib/server/db/test-db.ts';
import { createWorkshopService, type WorkshopService } from './service.ts';
import { createWorkshopStore } from './store.ts';

describe('workshop service', () => {
	let db: Db;
	let workshops: WorkshopService;
	let reset: () => Promise<void>;
	let close: () => Promise<void>;

	beforeAll(async () => {
		({ db, reset, close } = await openTestDb());
		workshops = createWorkshopService(createWorkshopStore(db));
	});

	afterEach(async () => {
		await reset();
	});

	afterAll(async () => {
		await close();
	});

	async function seedWorkshop(name: string) {
		return one(await db.insert(s.workshops).values({ name }).returning());
	}

	it('finds a workshop by name or by id', async () => {
		const existing = await seedWorkshop('Existing');

		expect(await workshops.find('Existing')).toStrictEqual(existing);
		expect(await workshops.find(existing.id)).toStrictEqual(existing);
	});

	it('refuses a missing workshop name and suggests creating it', async () => {
		await expect(workshops.find('Nowhere')).rejects.toThrow(
			'No workshop is named "Nowhere". Create it first: pnpm workshop:bootstrap "Nowhere" <email>'
		);
		expect(await db.select().from(s.workshops)).toStrictEqual([]);
	});

	it('refuses a missing workshop id', async () => {
		await expect(workshops.find('00000000-0000-4000-8000-000000000000')).rejects.toThrow(
			'No workshop has id 00000000-0000-4000-8000-000000000000.'
		);
	});

	it('refuses to guess between workshops with the same name', async () => {
		await seedWorkshop('Twin');
		await seedWorkshop('Twin');

		await expect(workshops.find('Twin')).rejects.toThrow(
			'More than one workshop is named "Twin". Pass its id instead.'
		);
	});

	it('creates a workshop with a trimmed name', async () => {
		const created = await workshops.create('  Brand New ');

		expect(created.name).toBe('Brand New');
		expect(await db.select().from(s.workshops)).toStrictEqual([created]);
	});

	it('refuses a blank name', async () => {
		await expect(workshops.create('   ')).rejects.toThrow('A workshop needs a name.');
		expect(await db.select().from(s.workshops)).toStrictEqual([]);
	});

	it('refuses a name that is already taken', async () => {
		await seedWorkshop('Taken');

		await expect(workshops.create(' Taken ')).rejects.toThrow(
			'A workshop named "Taken" already exists.'
		);
		expect(await db.select().from(s.workshops)).toHaveLength(1);
	});

	describe('resolve', () => {
		it('creates a workshop for an unknown name', async () => {
			const created = await workshops.resolve(' Fresh ');

			expect(created.name).toBe('Fresh');
			expect(await db.select().from(s.workshops)).toHaveLength(1);
		});

		it('returns the existing workshop for a known name or id', async () => {
			const existing = await seedWorkshop('Known');

			expect(await workshops.resolve('Known')).toStrictEqual(existing);
			expect(await workshops.resolve(existing.id)).toStrictEqual(existing);
			expect(await db.select().from(s.workshops)).toHaveLength(1);
		});

		it('refuses a duplicate name', async () => {
			await seedWorkshop('Twin');
			await seedWorkshop('Twin');

			await expect(workshops.resolve('Twin')).rejects.toThrow(
				'More than one workshop is named "Twin". Pass its id instead.'
			);
		});

		it('refuses a uuid that does not exist and creates nothing', async () => {
			await expect(workshops.resolve('00000000-0000-4000-8000-000000000000')).rejects.toThrow(
				'No workshop has id 00000000-0000-4000-8000-000000000000.'
			);
			expect(await db.select().from(s.workshops)).toStrictEqual([]);
		});
	});
});
