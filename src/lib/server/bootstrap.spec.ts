import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '#lib/server/db/client.ts';
import * as s from '#lib/server/db/schema.ts';
import { one, openTestDb } from '#lib/server/db/test-db.ts';
import { runBootstrap } from './bootstrap.ts';
import { createInviteService } from './invites/service.ts';
import { createInviteStore } from './invites/store.ts';
import { testDeps } from './invites/test-deps.ts';
import { createWorkshopService } from './workshops/service.ts';
import { createWorkshopStore } from './workshops/store.ts';

describe('workshop:bootstrap', () => {
	let db: Db;
	let t: ReturnType<typeof testDeps>;
	let services: Parameters<typeof runBootstrap>[0];
	let reset: () => Promise<void>;
	let close: () => Promise<void>;

	beforeAll(async () => {
		({ db, reset, close } = await openTestDb());
	});

	beforeEach(() => {
		t = testDeps();
		services = {
			workshops: createWorkshopService(createWorkshopStore(db)),
			invites: createInviteService(createInviteStore(db), t.deps)
		};
	});

	afterEach(async () => {
		await reset();
	});

	afterAll(async () => {
		await close();
	});

	it('creates the workshop, invites the first approver and mails them once', async () => {
		const outcome = await runBootstrap(services, 'New Shop', 'First@Example.com');

		expect(outcome.ok).toBe(true);
		expect((await db.select().from(s.workshops)).map((workshop) => workshop.name)).toStrictEqual([
			'New Shop'
		]);
		expect(t.sent.map((mail) => mail.to)).toStrictEqual(['first@example.com']);
		expect(await db.select().from(s.invites)).toMatchObject([
			{ email: 'first@example.com', role: 'approver' }
		]);
	});

	it('exits non-zero when the send fails but keeps the invite', async () => {
		t.send.mockRejectedValueOnce(new Error('down'));

		const outcome = await runBootstrap(services, 'New Shop', 'first@example.com');

		expect(outcome.ok).toBe(false);
		expect(outcome.lines.join(' ')).toContain('invite saved, email failed; rerun to retry');
		expect(await db.select().from(s.invites)).toHaveLength(1);
	});

	it('refuses once an approver exists and mails nothing', async () => {
		const workshop = one(await db.insert(s.workshops).values({ name: 'Shop' }).returning());
		const boss = one(
			await db
				.insert(s.users)
				.values({ email: 'boss@example.com', name: 'Boss', emailVerified: true })
				.returning()
		);
		await db
			.insert(s.memberships)
			.values({ userId: boss.id, workshopId: workshop.id, role: 'approver' });

		const outcome = await runBootstrap(services, workshop.id, 'second@example.com');

		expect(outcome).toStrictEqual({ ok: false, lines: ['This workshop already has an approver'] });
		expect(t.send).not.toHaveBeenCalled();
	});

	it('refuses a missing workshop id', async () => {
		const outcome = await runBootstrap(
			services,
			'00000000-0000-4000-8000-000000000000',
			'a@example.com'
		);

		expect(outcome.ok).toBe(false);
		expect(t.send).not.toHaveBeenCalled();
	});
});
