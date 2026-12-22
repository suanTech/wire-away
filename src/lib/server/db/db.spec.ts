import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from './client';
import { one, openTestDb } from './test-db';
import * as s from './schema';

const box = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };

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

async function seedJob(db: Db, workshopId: string, name: string) {
	const job = one(await db.insert(s.jobs).values({ workshopId, name }).returning());
	const asset = one(
		await db
			.insert(s.assets)
			.values({
				jobId: job.id,
				filename: `${name}.pdf`,
				contentType: 'application/pdf',
				byteSize: 10,
				storageKey: `${name}/asset`
			})
			.returning()
	);
	const page = one(
		await db
			.insert(s.pages)
			.values({ assetId: asset.id, jobId: job.id, pageNumber: 1, storageKey: `${name}/1` })
			.returning()
	);
	const run = one(await db.insert(s.analysisRuns).values({ jobId: job.id }).returning());
	const part = one(
		await db
			.insert(s.aiParts)
			.values({
				runId: run.id,
				jobId: job.id,
				pageId: page.id,
				tag: 'F1',
				kind: 'fuse',
				description: 'Fuse',
				box
			})
			.returning()
	);
	return { job, asset, page, run, part };
}

describe('database', () => {
	let db: Db;
	let reset: () => Promise<void>;
	let close: () => Promise<void>;
	let workshop: typeof s.workshops.$inferSelect;
	let user: typeof s.users.$inferSelect;
	let a: Awaited<ReturnType<typeof seedJob>>;
	let b: Awaited<ReturnType<typeof seedJob>>;

	beforeAll(async () => {
		({ db, reset, close } = await openTestDb());
	});

	afterAll(async () => {
		await close();
	});

	beforeEach(async () => {
		workshop = one(await db.insert(s.workshops).values({ name: 'Shop' }).returning());
		user = one(
			await db.insert(s.users).values({ email: 'alex@example.com', name: 'Alex' }).returning()
		);
		await db
			.insert(s.memberships)
			.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });
		a = await seedJob(db, workshop.id, 'a');
		b = await seedJob(db, workshop.id, 'b');
	});

	afterEach(async () => {
		await reset();
	});

	const decision = (over: Partial<typeof s.partDecisions.$inferInsert> = {}) =>
		db
			.insert(s.partDecisions)
			.values({
				jobId: a.job.id,
				tag: 'F1',
				aiPartId: a.part.id,
				action: 'confirm',
				aiSnapshot: { tag: 'F1' },
				decidedBy: user.id,
				...over
			})
			.returning();

	const rowsOf = async <T>(query: ReturnType<typeof sql>) => {
		const result = (await db.execute(query)) as T[] | { rows: T[] };
		return Array.isArray(result) ? result : result.rows;
	};

	const rawJson = (json: string) => sql`${json}::jsonb` as unknown as s.Box;

	const run = (over: Partial<typeof s.analysisRuns.$inferInsert>) =>
		db.insert(s.analysisRuns).values({ jobId: a.job.id, ...over });

	const part = (over: Partial<typeof s.aiParts.$inferInsert>) =>
		db.insert(s.aiParts).values({
			runId: a.run.id,
			jobId: a.job.id,
			pageId: a.page.id,
			kind: 'k',
			description: 'd',
			...over
		});

	const version = (over: Partial<typeof s.listVersions.$inferInsert> = {}) =>
		db.insert(s.listVersions).values({ jobId: a.job.id, version: 1, ...over });

	const item = (listVersionId: string, over: Partial<typeof s.listItems.$inferInsert> = {}) =>
		db
			.insert(s.listItems)
			.values({ listVersionId, position: 1, description: 'x', quantity: 1, ...over });

	it('links list items to their version and job alongside decisions', async () => {
		await decision();
		const v = one(await version().returning());
		await item(v.id, { description: 'Fuse', quantity: 2 });
		const rows = await db
			.select({ jobId: s.listVersions.jobId, description: s.listItems.description })
			.from(s.listItems)
			.innerJoin(s.listVersions, eq(s.listItems.listVersionId, s.listVersions.id));
		expect(rows).toStrictEqual([{ jobId: a.job.id, description: 'Fuse' }]);
		const stored = one(await db.select().from(s.listItems));
		expect(stored.sourceTags).toStrictEqual([]);
	});

	it('defines the decision foreign keys as set null on their own column only', async () => {
		const rows = await rowsOf<{ conname: string; deltype: string; cols: string[] }>(sql`
			select c.conname, c.confdeltype as deltype, array(
				select a.attname from pg_attribute a
				where a.attrelid = c.conrelid and a.attnum = any(c.confdelsetcols)
			) as cols
			from pg_constraint c
			where c.conname in ('part_decisions_ai_part_job_fkey', 'part_decisions_page_job_fkey')
			order by c.conname
		`);
		expect(rows.map((r) => [r.conname, r.deltype, r.cols])).toStrictEqual([
			['part_decisions_ai_part_job_fkey', 'n', ['ai_part_id']],
			['part_decisions_page_job_fkey', 'n', ['page_id']]
		]);
	});

	it('does not cascade from users to decisions or approvals', async () => {
		const rows = await rowsOf<{ conname: string; deltype: string }>(sql`
			select conname, confdeltype as deltype from pg_constraint
			where conname in ('part_decisions_decided_by_users_id_fk', 'list_versions_approved_by_users_id_fk')
			order by conname
		`);
		expect(rows.map((r) => [r.conname, r.deltype])).toStrictEqual([
			['list_versions_approved_by_users_id_fk', 'a'],
			['part_decisions_decided_by_users_id_fk', 'a']
		]);
	});

	it('keeps a decision and its page when its analysis run is deleted', async () => {
		const d = one(await decision({ pageId: a.page.id }));
		await db.delete(s.analysisRuns).where(eq(s.analysisRuns.id, a.run.id));
		const kept = one(await db.select().from(s.partDecisions).where(eq(s.partDecisions.id, d.id)));
		expect(kept.aiPartId).toBeNull();
		expect(kept.pageId).toBe(a.page.id);
		expect(kept.tag).toBe('F1');
		expect(kept.aiSnapshot).toStrictEqual({ tag: 'F1' });
	});

	it('nulls both links when the asset is deleted, since its pages and parts cascade', async () => {
		const d = one(await decision({ pageId: a.page.id }));
		await db.delete(s.assets).where(eq(s.assets.id, a.asset.id));
		expect(await db.select().from(s.pages).where(eq(s.pages.id, a.page.id))).toHaveLength(0);
		expect(await db.select().from(s.aiParts).where(eq(s.aiParts.id, a.part.id))).toHaveLength(0);
		const kept = one(await db.select().from(s.partDecisions).where(eq(s.partDecisions.id, d.id)));
		expect(kept.pageId).toBeNull();
		expect(kept.aiPartId).toBeNull();
		expect(kept.jobId).toBe(a.job.id);
		expect(kept.tag).toBe('F1');
	});

	it('cascades a job delete to everything under it and leaves other jobs', async () => {
		await decision();
		const v = one(await version().returning());
		await item(v.id);
		await db.delete(s.jobs).where(eq(s.jobs.id, a.job.id));
		for (const table of [
			s.assets,
			s.pages,
			s.analysisRuns,
			s.aiParts,
			s.partDecisions,
			s.listVersions,
			s.listItems
		]) {
			const rows = await db.select().from(table);
			expect(rows.filter((r) => 'jobId' in r && r.jobId === a.job.id)).toHaveLength(0);
		}
		expect(await db.select().from(s.listItems)).toHaveLength(0);
		expect(await db.select().from(s.assets)).toHaveLength(1);
		expect(await db.select().from(s.aiParts)).toHaveLength(1);
	});

	it('cascades a workshop delete to its jobs and memberships', async () => {
		await db.delete(s.workshops).where(eq(s.workshops.id, workshop.id));
		expect(await db.select().from(s.jobs)).toHaveLength(0);
		expect(await db.select().from(s.memberships)).toHaveLength(0);
		expect(await db.select().from(s.users)).toHaveLength(1);
	});

	it('rejects deleting a user who has decisions', async () => {
		await decision();
		expect(await constraintOf(db.delete(s.users).where(eq(s.users.id, user.id)))).toBe(
			'part_decisions_decided_by_users_id_fk'
		);
	});

	it('rejects deleting a user who approved a list version', async () => {
		await version({ approvedBy: user.id, approvedAt: new Date() });
		expect(await constraintOf(db.delete(s.users).where(eq(s.users.id, user.id)))).toBe(
			'list_versions_approved_by_users_id_fk'
		);
	});

	it('rejects rows that cross jobs', async () => {
		const cases: [string, PromiseLike<unknown>][] = [
			[
				'pages_asset_job_fkey',
				db
					.insert(s.pages)
					.values({ assetId: a.asset.id, jobId: b.job.id, pageNumber: 2, storageKey: 'x' })
			],
			['ai_parts_run_job_fkey', part({ jobId: b.job.id, pageId: b.page.id })],
			['ai_parts_page_job_fkey', part({ runId: b.run.id, jobId: b.job.id, pageId: a.page.id })],
			['part_decisions_ai_part_job_fkey', decision({ jobId: b.job.id })],
			[
				'part_decisions_page_job_fkey',
				decision({ jobId: b.job.id, aiPartId: null, pageId: a.page.id })
			]
		];
		for (const [name, query] of cases) {
			expect(await constraintOf(query)).toBe(name);
		}
	});

	describe('analysis_runs_pages_done_range', () => {
		it.each([
			['negative total', { pagesTotal: -1, pagesDone: 0 }],
			['negative done', { pagesTotal: 2, pagesDone: -1 }],
			['done above total', { pagesTotal: 2, pagesDone: 3 }]
		])('rejects %s', async (_, over) => {
			expect(await constraintOf(run(over))).toBe('analysis_runs_pages_done_range');
		});

		it.each([
			['zero of zero', { pagesTotal: 0, pagesDone: 0 }],
			['done at zero', { pagesTotal: 2, pagesDone: 0 }],
			['done equals total', { pagesTotal: 2, pagesDone: 2 }]
		])('accepts %s', async (_, over) => {
			expect(await constraintOf(run(over))).toBeNull();
		});
	});

	it('accepts the partial run status', async () => {
		await run({ status: 'partial' });
		const rows = await db.select().from(s.analysisRuns).where(eq(s.analysisRuns.status, 'partial'));
		expect(rows).toHaveLength(1);
	});

	it('rejects negative byte sizes and accepts zero', async () => {
		const asset = (byteSize: number, storageKey: string) =>
			db
				.insert(s.assets)
				.values({ jobId: a.job.id, filename: 'f', contentType: 'c', byteSize, storageKey });
		expect(await constraintOf(asset(-1, 'neg'))).toBe('assets_byte_size_nonneg');
		expect(await constraintOf(asset(0, 'zero'))).toBeNull();
	});

	it('rejects page numbers below 1 and accepts 1', async () => {
		const page = (pageNumber: number) =>
			db.insert(s.pages).values({
				assetId: a.asset.id,
				jobId: a.job.id,
				pageNumber,
				storageKey: `p${String(pageNumber)}`
			});
		expect(await constraintOf(page(0))).toBe('pages_page_number_min');
		expect(await constraintOf(page(2))).toBeNull();
	});

	describe.each([
		['ai_parts_box_range', (box: s.Box) => part({ box })],
		['part_decisions_box_range', (box: s.Box) => decision({ box })]
	])('%s', (name, insert) => {
		it.each([
			['x below 0', { x: -0.01, y: 0, w: 0.5, h: 0.5 }],
			['x above 1', { x: 1.01, y: 0, w: 0.5, h: 0.5 }],
			['y below 0', { x: 0, y: -0.01, w: 0.5, h: 0.5 }],
			['y above 1', { x: 0, y: 1.01, w: 0.5, h: 0.5 }],
			['w of 0', { x: 0, y: 0, w: 0, h: 0.5 }],
			['w above 1', { x: 0, y: 0, w: 1.01, h: 0.5 }],
			['h of 0', { x: 0, y: 0, w: 0.5, h: 0 }],
			['h above 1', { x: 0, y: 0, w: 0.5, h: 1.01 }]
		])('rejects %s', async (_, box) => {
			expect(await constraintOf(insert(box))).toBe(name);
		});

		it.each([
			['missing x', '{"y":0,"w":0.5,"h":0.5}'],
			['missing y', '{"x":0,"w":0.5,"h":0.5}'],
			['missing w', '{"x":0,"y":0,"h":0.5}'],
			['missing h', '{"x":0,"y":0,"w":0.5}'],
			['string x', '{"x":"0","y":0,"w":0.5,"h":0.5}'],
			['string y', '{"x":0,"y":"0","w":0.5,"h":0.5}'],
			['null w', '{"x":0,"y":0,"w":null,"h":0.5}'],
			['boolean h', '{"x":0,"y":0,"w":0.5,"h":true}'],
			['empty object', '{}'],
			['array', '[]'],
			['array of numbers', '[0,0,0.5,0.5]'],
			['JSON null', 'null'],
			['string', '"box"'],
			['number', '1']
		])('rejects %s', async (_, json) => {
			expect(await constraintOf(insert(rawJson(json)))).toBe(name);
		});

		it.each([
			['the full page', { x: 0, y: 0, w: 1, h: 1 }],
			['the far corner', { x: 1, y: 1, w: 0.01, h: 0.01 }],
			['extra keys', { x: 0.5, y: 0.5, w: 0.5, h: 0.5, label: 'z' }]
		])('accepts %s', async (_, box) => {
			expect(await constraintOf(insert(box))).toBeNull();
		});

		it('accepts no box', async () => {
			expect(await constraintOf(insert(null as unknown as s.Box))).toBeNull();
		});
	});

	describe('part_decisions_locatable', () => {
		it.each([
			['no tag and no box', { tag: null, box: null }],
			['empty tag and no box', { tag: '', box: null }],
			['blank tag and no box', { tag: '  \t ', box: null }]
		])('rejects %s', async (_, over) => {
			expect(await constraintOf(decision(over))).toBe('part_decisions_locatable');
		});

		it.each([
			['a tag only', { tag: 'F1', box: null }],
			['a box only', { tag: null, box }],
			['a blank tag with a box', { tag: ' ', box }]
		])('accepts %s', async (_, over) => {
			expect(await constraintOf(decision(over))).toBeNull();
		});
	});

	describe('part_decisions_snapshot_required', () => {
		it.each(['confirm', 'correct', 'remove'] as const)(
			'rejects %s without a snapshot',
			async (action) => {
				const over = action === 'correct' ? { field: 'f', value: 'v' } : {};
				expect(await constraintOf(decision({ action, aiSnapshot: null, ...over }))).toBe(
					'part_decisions_snapshot_required'
				);
			}
		);

		it('accepts add without a snapshot', async () => {
			expect(
				await constraintOf(decision({ action: 'add', aiSnapshot: null, payload: { tag: 'F9' } }))
			).toBeNull();
		});
	});

	describe('part_decisions_correct_needs_field_value', () => {
		it.each([
			['neither', {}],
			['only a field', { field: 'rating' }],
			['only a value', { value: '10A' }],
			['an empty field', { field: '', value: '10A' }],
			['a whitespace field', { field: '  ', value: '10A' }],
			['an empty value', { field: 'rating', value: '' }],
			['a whitespace value', { field: 'rating', value: ' \t' }]
		])('rejects correct with %s', async (_, over) => {
			expect(await constraintOf(decision({ action: 'correct', ...over }))).toBe(
				'part_decisions_correct_needs_field_value'
			);
		});

		it('accepts correct with a field and a value', async () => {
			expect(
				await constraintOf(decision({ action: 'correct', field: 'rating', value: '10A' }))
			).toBeNull();
		});

		it('does not require them for other actions', async () => {
			expect(await constraintOf(decision({ action: 'confirm' }))).toBeNull();
		});
	});

	describe('part_decisions_add_needs_payload', () => {
		it('rejects add without a payload', async () => {
			expect(await constraintOf(decision({ action: 'add', aiSnapshot: null }))).toBe(
				'part_decisions_add_needs_payload'
			);
		});

		it('accepts add with a payload', async () => {
			expect(
				await constraintOf(
					decision({ action: 'add', aiPartId: null, aiSnapshot: null, payload: { tag: 'F9' } })
				)
			).toBeNull();
		});
	});

	describe('part_decisions_no_field_value_on_confirm_remove', () => {
		it.each(['confirm', 'remove'] as const)('rejects %s with only a field', async (action) => {
			expect(await constraintOf(decision({ action, field: 'f' }))).toBe(
				'part_decisions_no_field_value_on_confirm_remove'
			);
		});

		it.each(['confirm', 'remove'] as const)('rejects %s with only a value', async (action) => {
			expect(await constraintOf(decision({ action, value: 'v' }))).toBe(
				'part_decisions_no_field_value_on_confirm_remove'
			);
		});

		it.each(['confirm', 'remove'] as const)('rejects %s with both', async (action) => {
			expect(await constraintOf(decision({ action, field: 'f', value: 'v' }))).toBe(
				'part_decisions_no_field_value_on_confirm_remove'
			);
		});

		it.each(['confirm', 'remove'] as const)('accepts %s with neither', async (action) => {
			expect(await constraintOf(decision({ action }))).toBeNull();
		});
	});

	it('accepts valid decisions of every action', async () => {
		await decision({ action: 'correct', field: 'rating', value: '10A' });
		await decision({ action: 'add', aiPartId: null, aiSnapshot: null, payload: { tag: 'F9' } });
		await decision({ action: 'remove' });
		await decision({ tag: null, aiPartId: null, box });
		expect(await db.select().from(s.partDecisions)).toHaveLength(4);
	});

	describe('list_versions', () => {
		it('rejects version 0 and accepts 1', async () => {
			expect(await constraintOf(version({ version: 0 }))).toBe('list_versions_version_min');
			expect(await constraintOf(version({ version: 1 }))).toBeNull();
		});

		it('rejects an approver without a time', async () => {
			expect(await constraintOf(version({ approvedBy: user.id }))).toBe(
				'list_versions_approval_pair'
			);
		});

		it('rejects a time without an approver', async () => {
			expect(await constraintOf(version({ approvedAt: new Date() }))).toBe(
				'list_versions_approval_pair'
			);
		});

		it('accepts both or neither', async () => {
			expect(await constraintOf(version({ version: 1 }))).toBeNull();
			expect(
				await constraintOf(version({ version: 2, approvedBy: user.id, approvedAt: new Date() }))
			).toBeNull();
		});

		it('rejects a duplicate version for a job and allows it for another job', async () => {
			await version();
			expect(await constraintOf(version())).toBe('list_versions_job_id_version_key');
			expect(await constraintOf(version({ jobId: b.job.id }))).toBeNull();
		});
	});

	describe('list_items', () => {
		it('rejects quantity 0 and accepts 1', async () => {
			const v = one(await version().returning());
			expect(await constraintOf(item(v.id, { quantity: 0 }))).toBe('list_items_quantity_positive');
			expect(await constraintOf(item(v.id, { quantity: 1 }))).toBeNull();
		});

		it('rejects duplicate positions', async () => {
			const v = one(await version().returning());
			await item(v.id);
			expect(await constraintOf(item(v.id))).toBe('list_items_list_version_id_position_key');
		});
	});

	describe('uniques', () => {
		it('rejects duplicate emails', async () => {
			expect(
				await constraintOf(db.insert(s.users).values({ email: 'alex@example.com', name: 'Other' }))
			).toBe('users_email_lower_key');
		});

		it('rejects workshop names that differ only by case or padding', async () => {
			await db.insert(s.workshops).values({ name: 'Acme Panels' });

			expect(await constraintOf(db.insert(s.workshops).values({ name: '  acme PANELS ' }))).toBe(
				'workshops_name_normalized_key'
			);
		});

		it('allows only one account per user and one user per Google subject', async () => {
			const user = one(
				await db
					.insert(s.users)
					.values({ email: 'one-account@example.com', name: 'One' })
					.returning()
			);
			const other = one(
				await db.insert(s.users).values({ email: 'other@example.com', name: 'Other' }).returning()
			);
			await db.insert(s.accounts).values({ userId: user.id, providerId: 'google', accountId: 'a' });

			expect(
				await constraintOf(
					db.insert(s.accounts).values({ userId: user.id, providerId: 'google', accountId: 'b' })
				)
			).toBe('accounts_user_id_key');
			expect(
				await constraintOf(
					db.insert(s.accounts).values({ userId: other.id, providerId: 'google', accountId: 'a' })
				)
			).toBe('accounts_provider_id_account_id_key');
		});

		it('rejects a duplicate page number within an asset', async () => {
			expect(
				await constraintOf(
					db
						.insert(s.pages)
						.values({ assetId: a.asset.id, jobId: a.job.id, pageNumber: 1, storageKey: 'dup' })
				)
			).toBe('pages_asset_id_page_number_key');
		});

		it('rejects a duplicate asset storage key', async () => {
			expect(
				await constraintOf(
					db.insert(s.assets).values({
						jobId: b.job.id,
						filename: 'f',
						contentType: 'c',
						byteSize: 1,
						storageKey: 'a/asset'
					})
				)
			).toBe('assets_storage_key_unique');
		});

		it('rejects a duplicate membership', async () => {
			expect(
				await constraintOf(
					db
						.insert(s.memberships)
						.values({ userId: user.id, workshopId: workshop.id, role: 'approver' })
				)
			).toBe('memberships_user_id_workshop_id_pk');
		});
	});

	it('rejects a mixed-case user email written straight to the table', async () => {
		expect(
			await constraintOf(db.insert(s.users).values({ email: 'Mixed@Example.com', name: 'Mixed' }))
		).toBe('users_email_lowercase');
	});

	it('keeps decisions of other jobs when one job is deleted', async () => {
		await decision();
		await decision({ jobId: b.job.id, aiPartId: b.part.id });
		await db.delete(s.jobs).where(eq(s.jobs.id, a.job.id));
		const left = await db.select().from(s.partDecisions);
		expect(left.map((d) => d.jobId)).toStrictEqual([b.job.id]);
	});
});
