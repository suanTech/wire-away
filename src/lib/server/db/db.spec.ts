import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from './client';
import { openTestDb } from './test-db';
import * as s from './schema';

const box = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };

async function constraintOf(promise: PromiseLike<unknown>) {
	try {
		await promise;
	} catch (error) {
		let current: unknown = error;
		while (current instanceof Error) {
			const constraint = (current as Error & { constraint?: string }).constraint;
			if (constraint) return constraint;
			current = current.cause;
		}
		throw error;
	}
	return null;
}

async function seedJob(db: Db, workshopId: string, name: string) {
	const [job] = await db.insert(s.jobs).values({ workshopId, name }).returning();
	const [asset] = await db
		.insert(s.assets)
		.values({
			jobId: job.id,
			filename: `${name}.pdf`,
			contentType: 'application/pdf',
			byteSize: 10,
			storageKey: `${name}/asset`
		})
		.returning();
	const [page] = await db
		.insert(s.pages)
		.values({ assetId: asset.id, jobId: job.id, pageNumber: 1, storageKey: `${name}/1` })
		.returning();
	const [run] = await db.insert(s.analysisRuns).values({ jobId: job.id }).returning();
	const [part] = await db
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
		.returning();
	return { job, asset, page, run, part };
}

describe('database', () => {
	let db: Db;
	let close: () => Promise<void>;
	let workshop: typeof s.workshops.$inferSelect;
	let user: typeof s.users.$inferSelect;
	let a: Awaited<ReturnType<typeof seedJob>>;
	let b: Awaited<ReturnType<typeof seedJob>>;

	beforeEach(async () => {
		({ db, close } = await openTestDb());
		[workshop] = await db.insert(s.workshops).values({ name: 'Shop' }).returning();
		[user] = await db
			.insert(s.users)
			.values({ email: 'Alex@Example.com', name: 'Alex' })
			.returning();
		await db
			.insert(s.memberships)
			.values({ userId: user.id, workshopId: workshop.id, role: 'reviewer' });
		a = await seedJob(db, workshop.id, 'a');
		b = await seedJob(db, workshop.id, 'b');
	});

	afterEach(async () => {
		await close();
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

	it('stores the chain through to list items', async () => {
		await decision();
		const [version] = await db
			.insert(s.listVersions)
			.values({ jobId: a.job.id, version: 1 })
			.returning();
		await db.insert(s.listItems).values({
			listVersionId: version.id,
			position: 1,
			description: 'Fuse',
			quantity: 2
		});
		const items = await db.select().from(s.listItems);
		expect(items).toHaveLength(1);
		expect(items[0].sourceTags).toEqual([]);
	});

	it('nulls only the linked column when a decision parent is deleted', async () => {
		type Row = { conname: string; cols: string[] | null };
		const result = (await db.execute(sql`
			select c.conname, array(
				select a.attname from pg_attribute a
				where a.attrelid = c.conrelid and a.attnum = any(c.confdelsetcols)
			) as cols
			from pg_constraint c
			where c.conname in ('part_decisions_ai_part_job_fkey', 'part_decisions_page_job_fkey')
			order by c.conname
		`)) as Row[] | { rows: Row[] };
		const rows = Array.isArray(result) ? result : result.rows;
		expect(rows.map((r) => [r.conname, r.cols])).toEqual([
			['part_decisions_ai_part_job_fkey', ['ai_part_id']],
			['part_decisions_page_job_fkey', ['page_id']]
		]);
	});

	it('keeps a decision when its analysis run is deleted', async () => {
		const [d] = await decision();
		await db.delete(s.analysisRuns).where(eq(s.analysisRuns.id, a.run.id));
		const [kept] = await db.select().from(s.partDecisions).where(eq(s.partDecisions.id, d.id));
		expect(kept.aiPartId).toBeNull();
		expect(kept.tag).toBe('F1');
		expect(kept.aiSnapshot).toEqual({ tag: 'F1' });
		expect(kept.pageId).toBeNull();
	});

	it('keeps a decision when its asset is deleted', async () => {
		const [d] = await decision({ pageId: a.page.id });
		await db.delete(s.assets).where(eq(s.assets.id, a.asset.id));
		const [kept] = await db.select().from(s.partDecisions).where(eq(s.partDecisions.id, d.id));
		expect(kept.pageId).toBeNull();
		expect(kept.aiPartId).toBeNull();
		expect(kept.jobId).toBe(a.job.id);
		expect(kept.tag).toBe('F1');
	});

	it('cascades when a job is deleted', async () => {
		await decision();
		await db.delete(s.jobs).where(eq(s.jobs.id, a.job.id));
		expect(await db.select().from(s.assets)).toHaveLength(1);
		expect(await db.select().from(s.aiParts)).toHaveLength(1);
		expect(await db.select().from(s.partDecisions)).toHaveLength(0);
	});

	it('rejects rows that cross jobs', async () => {
		const cases: [string, PromiseLike<unknown>][] = [
			[
				'pages_asset_job_fkey',
				db
					.insert(s.pages)
					.values({ assetId: a.asset.id, jobId: b.job.id, pageNumber: 2, storageKey: 'x' })
			],
			[
				'ai_parts_run_job_fkey',
				db.insert(s.aiParts).values({
					runId: a.run.id,
					jobId: b.job.id,
					pageId: b.page.id,
					kind: 'k',
					description: 'd'
				})
			],
			[
				'ai_parts_page_job_fkey',
				db.insert(s.aiParts).values({
					runId: b.run.id,
					jobId: b.job.id,
					pageId: a.page.id,
					kind: 'k',
					description: 'd'
				})
			],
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

	it('rejects values that break check constraints', async () => {
		const badRun = (over: Partial<typeof s.analysisRuns.$inferInsert>) =>
			db.insert(s.analysisRuns).values({ jobId: a.job.id, ...over });
		const badPart = (over: Partial<typeof s.aiParts.$inferInsert>) =>
			db.insert(s.aiParts).values({
				runId: a.run.id,
				jobId: a.job.id,
				pageId: a.page.id,
				kind: 'k',
				description: 'd',
				...over
			});
		const [version] = await db
			.insert(s.listVersions)
			.values({ jobId: a.job.id, version: 1 })
			.returning();
		const cases: [string, PromiseLike<unknown>][] = [
			['analysis_runs_pages_done_range', badRun({ pagesTotal: -1, pagesDone: 0 })],
			['analysis_runs_pages_done_range', badRun({ pagesTotal: 2, pagesDone: 3 })],
			[
				'assets_byte_size_nonneg',
				db.insert(s.assets).values({
					jobId: a.job.id,
					filename: 'f',
					contentType: 'c',
					byteSize: -1,
					storageKey: 'neg'
				})
			],
			[
				'pages_page_number_min',
				db
					.insert(s.pages)
					.values({ assetId: a.asset.id, jobId: a.job.id, pageNumber: 0, storageKey: 'p0' })
			],
			['ai_parts_box_range', badPart({ box: { x: 0, y: 0, w: 1.5, h: 0.2 } })],
			['ai_parts_box_range', badPart({ box: { x: 0, y: 0, w: 0, h: 0.2 } })],
			[
				'list_versions_version_min',
				db.insert(s.listVersions).values({ jobId: a.job.id, version: 0 })
			],
			[
				'list_versions_approval_pair',
				db.insert(s.listVersions).values({ jobId: a.job.id, version: 2, approvedBy: user.id })
			],
			[
				'list_items_quantity_positive',
				db
					.insert(s.listItems)
					.values({ listVersionId: version.id, position: 1, description: 'x', quantity: 0 })
			],
			['part_decisions_locatable', decision({ tag: null, box: null })],
			['part_decisions_box_range', decision({ box: { x: 2, y: 0, w: 0.1, h: 0.1 } })],
			['part_decisions_snapshot_required', decision({ aiSnapshot: null })],
			[
				'part_decisions_correct_needs_field_value',
				decision({ action: 'correct', field: '', value: 'x' })
			],
			['part_decisions_correct_needs_field_value', decision({ action: 'correct' })],
			['part_decisions_add_needs_payload', decision({ action: 'add', aiSnapshot: null })],
			[
				'part_decisions_no_field_value_on_confirm_remove',
				decision({ action: 'remove', field: 'f', value: 'v' })
			]
		];
		for (const [name, query] of cases) {
			expect(await constraintOf(query)).toBe(name);
		}
	});

	it('accepts valid decisions of every action', async () => {
		await decision({ action: 'correct', field: 'rating', value: '10A' });
		await decision({ action: 'add', aiPartId: null, aiSnapshot: null, payload: { tag: 'F9' } });
		await decision({ action: 'remove' });
		await decision({ tag: null, aiPartId: null, box });
		expect(await db.select().from(s.partDecisions)).toHaveLength(4);
	});

	it('rejects duplicate emails regardless of case', async () => {
		expect(
			await constraintOf(db.insert(s.users).values({ email: 'alex@example.COM', name: 'Other' }))
		).toBe('users_email_lower_key');
	});

	it('rejects duplicate list item positions', async () => {
		const [version] = await db
			.insert(s.listVersions)
			.values({ jobId: a.job.id, version: 1 })
			.returning();
		const item = { listVersionId: version.id, position: 1, description: 'x', quantity: 1 };
		await db.insert(s.listItems).values(item);
		expect(await constraintOf(db.insert(s.listItems).values(item))).toBe(
			'list_items_list_version_id_position_key'
		);
	});
});
