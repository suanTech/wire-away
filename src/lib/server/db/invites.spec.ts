import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from './client';
import {
	acceptPendingInvites,
	createInvite,
	findOrCreateWorkshop,
	hasPendingInvite
} from './invites';
import { one, openTestDb } from './test-db';
import * as s from './schema';

async function constraintOf(promise: PromiseLike<unknown>) {
	try {
		await promise;
	} catch (error) {
		let current: unknown = error;
		while (current instanceof Error) {
			const constraint = (current as Error & { constraint?: string }).constraint;
			if (constraint) {
				return constraint;
			}
			current = current.cause;
		}
		throw error;
	}
	return null;
}

describe('invites', () => {
	let db: Db;
	let reset: () => Promise<void>;
	let close: () => Promise<void>;

	beforeAll(async () => {
		({ db, reset, close } = await openTestDb());
	});

	afterEach(async () => {
		await reset();
	});

	afterAll(async () => {
		await close();
	});

	async function seedWorkshop(name = 'Acme Panels') {
		return one(await db.insert(s.workshops).values({ name }).returning());
	}

	it('stores invite emails lower-cased and trimmed', async () => {
		const workshop = await seedWorkshop();

		const invite = await createInvite(db, {
			workshopId: workshop.id,
			email: ' Someone@Example.COM ',
			role: 'reviewer'
		});

		expect(invite).toMatchObject({ email: 'someone@example.com', acceptedAt: null });
	});

	it('refuses a second invite for the same email in the same workshop', async () => {
		const workshop = await seedWorkshop();
		await createInvite(db, { workshopId: workshop.id, email: 'a@example.com', role: 'reviewer' });

		await expect(
			createInvite(db, { workshopId: workshop.id, email: 'A@example.com', role: 'approver' })
		).rejects.toThrow('a@example.com is already invited to this workshop');
	});

	it('rejects a mixed-case email written straight to the table', async () => {
		const workshop = await seedWorkshop();

		expect(
			await constraintOf(
				db.insert(s.invites).values({ workshopId: workshop.id, email: 'A@x.com', role: 'reviewer' })
			)
		).toBe('invites_email_lowercase');
	});

	it('finds pending invites case-insensitively and ignores accepted ones', async () => {
		const workshop = await seedWorkshop();
		await createInvite(db, { workshopId: workshop.id, email: 'p@example.com', role: 'reviewer' });

		expect(await hasPendingInvite(db, 'P@Example.com')).toBe(true);
		expect(await hasPendingInvite(db, 'other@example.com')).toBe(false);

		const user = one(
			await db.insert(s.users).values({ email: 'P@example.com', name: 'P' }).returning()
		);
		expect(await acceptPendingInvites(db, user.id)).toBe(1);
		expect(await hasPendingInvite(db, 'p@example.com')).toBe(false);
		expect(await acceptPendingInvites(db, user.id)).toBe(0);
	});

	it('keeps an existing membership when a member has another pending invite to the same workshop', async () => {
		const workshop = await seedWorkshop();
		const user = one(
			await db.insert(s.users).values({ email: 'member@example.com', name: 'M' }).returning()
		);
		await db
			.insert(s.memberships)
			.values({ userId: user.id, workshopId: workshop.id, role: 'approver' });
		const invite = await createInvite(db, {
			workshopId: workshop.id,
			email: 'member@example.com',
			role: 'reviewer'
		});

		expect(await acceptPendingInvites(db, user.id)).toBe(1);

		expect(await db.select({ role: s.memberships.role }).from(s.memberships)).toStrictEqual([
			{ role: 'approver' }
		]);
		const accepted = one(await db.select().from(s.invites));
		expect(accepted.id).toBe(invite.id);
		expect(accepted.acceptedAt).toBeInstanceOf(Date);
	});

	it('finds a workshop by name or id and creates one for a new name', async () => {
		const existing = await seedWorkshop('Existing');

		expect(await findOrCreateWorkshop(db, 'Existing')).toStrictEqual({
			workshop: existing,
			created: false
		});
		expect(await findOrCreateWorkshop(db, existing.id)).toStrictEqual({
			workshop: existing,
			created: false
		});
		const made = await findOrCreateWorkshop(db, 'Brand New');
		expect(made.created).toBe(true);
		expect(made.workshop.name).toBe('Brand New');
		await expect(findOrCreateWorkshop(db, '00000000-0000-4000-8000-000000000000')).rejects.toThrow(
			'No workshop has id 00000000-0000-4000-8000-000000000000'
		);
	});

	it('refuses to guess between workshops with the same name', async () => {
		await seedWorkshop('Twin');
		await seedWorkshop('Twin');

		await expect(findOrCreateWorkshop(db, 'Twin')).rejects.toThrow(
			'More than one workshop is named "Twin". Pass its id instead.'
		);
	});
});
