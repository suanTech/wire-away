import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from './client';
import {
	acceptPendingInvites,
	createInvite,
	findOrCreateWorkshop,
	hasPendingInvite,
	mayHoldSession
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

	async function seedUser(email: string, emailVerified = true) {
		return one(
			await db.insert(s.users).values({ email, name: 'Person', emailVerified }).returning()
		);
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
		).rejects.toThrow('a@example.com already has a pending invite to this workshop');
	});

	it('invites a removed member again once their old invite was accepted', async () => {
		const workshop = await seedWorkshop();
		await createInvite(db, {
			workshopId: workshop.id,
			email: 'back@example.com',
			role: 'reviewer'
		});
		const user = await seedUser('back@example.com');
		await acceptPendingInvites(db, user.id);
		await db.delete(s.memberships);

		const again = await createInvite(db, {
			workshopId: workshop.id,
			email: 'back@example.com',
			role: 'approver'
		});

		expect(again).toMatchObject({ email: 'back@example.com', role: 'approver', acceptedAt: null });
		expect(await db.select().from(s.invites)).toHaveLength(2);
	});

	it('refuses to invite someone who is already a member of the workshop', async () => {
		const workshop = await seedWorkshop();
		const user = await seedUser('Member@example.com');
		await db
			.insert(s.memberships)
			.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });

		await expect(
			createInvite(db, { workshopId: workshop.id, email: 'member@EXAMPLE.com', role: 'approver' })
		).rejects.toThrow('member@example.com is already a member of this workshop');
		expect(await db.select().from(s.invites)).toStrictEqual([]);
	});

	it('still allows two pending invites for one email in different workshops', async () => {
		const first = await seedWorkshop('First');
		const second = await seedWorkshop('Second');
		await createInvite(db, { workshopId: first.id, email: 'two@example.com', role: 'reviewer' });

		await createInvite(db, { workshopId: second.id, email: 'two@example.com', role: 'reviewer' });

		expect(await db.select().from(s.invites)).toHaveLength(2);
	});

	it('enforces one pending invite per workshop and email in the database', async () => {
		const workshop = await seedWorkshop();
		const row = { workshopId: workshop.id, email: 'dup@example.com', role: 'reviewer' as const };
		await db.insert(s.invites).values(row);

		expect(await constraintOf(db.insert(s.invites).values(row))).toBe(
			'invites_workshop_id_email_pending_key'
		);
		expect(
			await constraintOf(db.insert(s.invites).values({ ...row, acceptedAt: new Date() }))
		).toBeNull();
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

		const user = await seedUser('P@example.com');
		expect(await acceptPendingInvites(db, user.id)).toBe(1);
		expect(await hasPendingInvite(db, 'p@example.com')).toBe(false);
		expect(await acceptPendingInvites(db, user.id)).toBe(0);
	});

	it('keeps an existing membership when a member has another pending invite to the same workshop', async () => {
		const workshop = await seedWorkshop();
		const user = await seedUser('member@example.com');
		await db
			.insert(s.memberships)
			.values({ userId: user.id, workshopId: workshop.id, role: 'approver' });
		const invite = one(
			await db
				.insert(s.invites)
				.values({ workshopId: workshop.id, email: 'member@example.com', role: 'reviewer' })
				.returning()
		);

		expect(await acceptPendingInvites(db, user.id)).toBe(1);

		expect(await db.select({ role: s.memberships.role }).from(s.memberships)).toStrictEqual([
			{ role: 'approver' }
		]);
		const accepted = one(await db.select().from(s.invites));
		expect(accepted.id).toBe(invite.id);
		expect(accepted.acceptedAt).toBeInstanceOf(Date);
	});

	it('gives an unverified user no memberships from pending invites', async () => {
		const workshop = await seedWorkshop();
		await createInvite(db, { workshopId: workshop.id, email: 'u@example.com', role: 'reviewer' });
		const user = await seedUser('u@example.com', false);

		expect(await acceptPendingInvites(db, user.id)).toBe(0);

		expect(await db.select().from(s.memberships)).toStrictEqual([]);
		expect(await hasPendingInvite(db, 'u@example.com')).toBe(true);
	});

	it('gives a verified user the memberships from pending invites', async () => {
		const workshop = await seedWorkshop();
		await createInvite(db, { workshopId: workshop.id, email: 'v@example.com', role: 'approver' });
		const user = await seedUser('v@example.com');

		expect(await acceptPendingInvites(db, user.id)).toBe(1);

		expect(
			await db
				.select({ userId: s.memberships.userId, role: s.memberships.role })
				.from(s.memberships)
		).toStrictEqual([{ userId: user.id, role: 'approver' }]);
	});

	describe('mayHoldSession', () => {
		it('allows a verified member', async () => {
			const workshop = await seedWorkshop();
			const user = await seedUser('m@example.com');
			await db
				.insert(s.memberships)
				.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });

			expect(await mayHoldSession(db, user.id)).toBe(true);
		});

		it('allows a verified user with a pending invite matched case-insensitively', async () => {
			const workshop = await seedWorkshop();
			await createInvite(db, { workshopId: workshop.id, email: 'p@example.com', role: 'reviewer' });
			const user = await seedUser('P@Example.com');

			expect(await mayHoldSession(db, user.id)).toBe(true);
		});

		it('refuses a user with no memberships and no pending invites', async () => {
			const workshop = await seedWorkshop();
			await createInvite(db, {
				workshopId: workshop.id,
				email: 'gone@example.com',
				role: 'reviewer'
			});
			const user = await seedUser('gone@example.com');
			await acceptPendingInvites(db, user.id);
			await db.delete(s.memberships);

			expect(await mayHoldSession(db, user.id)).toBe(false);
		});

		it('refuses an unverified member', async () => {
			const workshop = await seedWorkshop();
			const user = await seedUser('m@example.com', false);
			await db
				.insert(s.memberships)
				.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });

			expect(await mayHoldSession(db, user.id)).toBe(false);
		});

		it('refuses an unknown user id', async () => {
			expect(await mayHoldSession(db, '00000000-0000-4000-8000-000000000000')).toBe(false);
		});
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
