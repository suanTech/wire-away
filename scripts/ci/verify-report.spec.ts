import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	audit,
	summarize,
	viewports,
	writeReport,
	type EvidenceFile,
	type Row
} from './verify-report.ts';

const run = 'sha/1-abc';
const expected: Record<string, string> = { 'A-1': '7' };

let dir = '';

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-report-'));
});

afterEach(() => {
	fs.rmSync(dir, { recursive: true, force: true });
});

function png(width: number, height: number) {
	const data = Buffer.alloc(200);
	data.write('PNG', 1, 'ascii');
	data.writeUInt32BE(width, 16);
	data.writeUInt32BE(height, 20);
	return data;
}

function proofFile(project: string, id = 'A-1', overrides: Partial<EvidenceFile> = {}) {
	const viewport = viewports[project] ?? { width: 0, height: 0 };
	const filename = path.join('7', id, project, '1.png');
	const data = png(viewport.width, viewport.height);
	fs.mkdirSync(path.join(dir, path.dirname(filename)), { recursive: true });
	fs.writeFileSync(path.join(dir, filename), data);
	return {
		filename,
		hash: createHash('sha256').update(data).digest('hex'),
		id,
		description: 'Looks right',
		run,
		route: '/sign-in',
		viewport,
		...overrides
	};
}

function goodRows(id = 'A-1'): Row[] {
	return Object.keys(viewports).map((project) => ({
		id,
		issue: '7',
		project,
		status: 'passed',
		steps: [`${id} · Looks right`],
		files: [proofFile(project, id)]
	}));
}

function problemsFor(rows: Row[], criteria = expected, token = run, capture = true) {
	return audit(criteria, rows, { dir, run: token, capture }).problems;
}

describe('audit', () => {
	it('accepts a complete, fresh, passing run', () => {
		expect(problemsFor(goodRows())).toStrictEqual([]);
	});

	it('rejects a criterion that has no journey', () => {
		const missing = problemsFor(goodRows(), { ...expected, 'B-1': '7' }).filter((problem) =>
			problem.startsWith('B-1 ')
		);
		expect(missing).toHaveLength(3);
		expect(missing[0]).toContain('Expected one pass, got missing');
	});

	it('rejects a journey that has no criterion', () => {
		expect(problemsFor([...goodRows(), ...goodRows('C-1')])).toContain('Unmapped test C-1 phone');
	});

	it('rejects evidence from a stale run', () => {
		expect(problemsFor(goodRows(), expected, `${run}-stale`)).toContain(
			'A-1 phone Stale or mismatched evidence'
		);
	});

	it('rejects a skipped journey', () => {
		const rows = goodRows().map((row, index) =>
			index === 0 ? { ...row, status: 'skipped' } : row
		);
		expect(problemsFor(rows)[0]).toContain('Expected one pass, got skipped');
	});

	it('rejects a deleted screenshot', () => {
		const rows = goodRows();
		fs.unlinkSync(path.join(dir, rows[0]?.files[0]?.filename ?? ''));
		expect(problemsFor(rows)[0]).toContain('Missing 7');
	});

	it('rejects a screenshot whose bytes changed', () => {
		const rows = goodRows();
		fs.appendFileSync(path.join(dir, rows[0]?.files[0]?.filename ?? ''), 'x');
		expect(problemsFor(rows)[0]).toContain('Digest mismatch');
	});

	it('rejects a screenshot at the wrong size', () => {
		const rows = goodRows();
		const wrong = png(10, 10);
		const file = rows[0]?.files[0];
		fs.writeFileSync(path.join(dir, file?.filename ?? ''), wrong);
		const hash = createHash('sha256').update(wrong).digest('hex');
		const tampered = rows.map((row, index) =>
			index === 0 && file ? { ...row, files: [{ ...file, hash }] } : row
		);
		expect(problemsFor(tampered)[0]).toContain('Invalid image dimensions');
	});

	it('rejects a project whose viewport was never captured', () => {
		const rows = goodRows().map((row, index) =>
			index === 0
				? { ...row, files: [proofFile(row.project, 'A-1', { viewport: { width: 1, height: 1 } })] }
				: row
		);
		expect(problemsFor(rows)[0]).toContain('Required viewport missing');
	});

	it('rejects a step without a screenshot when capturing', () => {
		const rows = goodRows().map((row, index) => (index === 0 ? { ...row, files: [] } : row));
		expect(problemsFor(rows)[0]).toContain('Missing screenshot or step');
	});

	it('rejects a journey with no asserted step', () => {
		const rows = goodRows().map((row, index) =>
			index === 0 ? { ...row, steps: [], files: [] } : row
		);
		expect(problemsFor(rows)[0]).toContain('Missing assertion step');
	});

	it('rejects duplicate results for one criterion and project', () => {
		expect(problemsFor([...goodRows(), ...goodRows()])[0]).toContain('Expected one result, got 2');
	});

	it('requires no attachments when not capturing', () => {
		const bare = goodRows().map((row) => ({ ...row, files: [] }));
		expect(problemsFor(bare, expected, run, false)).toStrictEqual([]);
		expect(problemsFor(goodRows(), expected, run, false)[0]).toContain('Unexpected CI attachment');
	});
});

describe('writeReport', () => {
	it('marks passing rows checked and failing rows unchecked with their error', () => {
		const rows = goodRows();
		const failing = rows.map((row, index) =>
			index === 0 ? { ...row, status: 'failed', error: '<b>boom</b>' } : row
		);
		writeReport(dir, audit(expected, failing, { dir, run, capture: true }), run, 'Title');
		const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
		expect(html).toContain('✓ passed');
		expect(html).toContain('☐ failed');
		expect(html).toContain('&lt;b&gt;boom&lt;/b&gt;');
		expect(html).not.toContain('<b>boom');
	});

	it('links every screenshot to its route and description', () => {
		writeReport(dir, audit(expected, goodRows(), { dir, run, capture: true }), run, 'Title');
		const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
		expect(html.match(/href="/g)).toHaveLength(3);
		expect(html).toContain('/sign-in · Looks right');
	});

	it('fails when a linked file is missing', () => {
		const result = audit(expected, goodRows(), { dir, run, capture: true });
		fs.unlinkSync(path.join(dir, result.rows[0]?.files[0]?.filename ?? ''));
		expect(() => {
			writeReport(dir, result, run, 'Title');
		}).toThrow('Broken report link');
	});

	it('labels failure files without a description as trace and screenshot', () => {
		const zip = path.join('7', 'A-1', 'phone', '2.zip');
		const shot = path.join('7', 'A-1', 'phone', '3.png');
		fs.mkdirSync(path.join(dir, path.dirname(zip)), { recursive: true });
		fs.writeFileSync(path.join(dir, zip), 'zip');
		fs.writeFileSync(path.join(dir, shot), 'png');
		const row: Row = {
			id: 'A-1',
			project: 'phone',
			status: 'failed',
			steps: [],
			files: [
				{ filename: zip, hash: 'x' },
				{ filename: shot, hash: 'y' }
			]
		};
		writeReport(dir, { rows: [{ ...row, issues: ['failed'] }], problems: [] }, run, 'Title');
		const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
		expect(html).toContain('>Failure trace<');
		expect(html).toContain('>Failure screenshot<');
	});
});

describe('summarize', () => {
	it('reports each criterion per project and counts screenshots per project', () => {
		const rows = goodRows().map((row, index) => (index === 1 ? { ...row, status: 'failed' } : row));
		const result = summarize(audit(expected, rows, { dir, run, capture: true }).rows);
		expect(result.criteria).toStrictEqual([
			{ id: 'A-1', issue: '7', projects: { phone: true, desktop: false, webkit: true } }
		]);
		expect(result.screenshots).toStrictEqual({ phone: 1, desktop: 1, webkit: 1 });
	});
});
