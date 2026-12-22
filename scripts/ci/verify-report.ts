import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

export type Viewport = { width: number; height: number };

export type EvidenceFile = {
	filename: string;
	hash: string;
	id?: string;
	description?: string;
	run?: string;
	route?: string;
	viewport?: Viewport;
};

export type Row = {
	id: string;
	issue?: string;
	project: string;
	status: string;
	error?: string;
	steps: string[];
	files: EvidenceFile[];
};

export type AuditedRow = Row & { issues: string[] };

export type Audit = { rows: AuditedRow[]; problems: string[] };

export const viewports: Record<string, Viewport> = {
	phone: { width: 390, height: 844 },
	desktop: { width: 1360, height: 900 },
	webkit: { width: 390, height: 844 }
};

function sha256(data: Buffer) {
	return createHash('sha256').update(data).digest('hex');
}

function escapeHtml(value: string) {
	return stripVTControlCharacters(value)
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

function validPng(data: Buffer, viewport: Viewport) {
	return (
		data.length >= 100 &&
		data.toString('ascii', 1, 4) === 'PNG' &&
		data.readUInt32BE(16) === viewport.width &&
		data.readUInt32BE(20) === viewport.height
	);
}

function auditFile(
	dir: string,
	file: EvidenceFile,
	context: { id: string; run: string; steps: string[] }
) {
	const { id, run, steps } = context;
	const full = path.join(dir, file.filename);
	if (!fs.existsSync(full)) {
		return [`Missing ${file.filename}`];
	}
	const data = fs.readFileSync(full);
	const issues = sha256(data) === file.hash ? [] : ['Digest mismatch'];
	if (file.description === undefined || file.viewport === undefined) {
		return issues;
	}
	if (file.id !== id || file.run !== run || !steps.includes(`${id} · ${file.description}`)) {
		issues.push('Stale or mismatched evidence');
	}
	if (!validPng(data, file.viewport)) {
		issues.push('Invalid image dimensions');
	}
	return issues;
}

function auditRow(
	dir: string,
	row: Row,
	context: { id: string; viewport: Viewport; run: string; capture: boolean }
) {
	const { id, viewport, run, capture } = context;
	const proofs = row.files.filter((file) => file.description !== undefined);
	const issues: string[] = [];
	if (row.status !== 'passed') {
		issues.push(`Expected one pass, got ${row.status}`);
	}
	if (row.steps.length === 0) {
		issues.push('Missing assertion step');
	}
	if (!capture && row.files.length > 0) {
		issues.push('Unexpected CI attachment');
	}
	if (capture && proofs.length !== row.steps.length) {
		issues.push('Missing screenshot or step');
	}
	if (
		capture &&
		!proofs.some(
			(file) => file.viewport?.width === viewport.width && file.viewport.height === viewport.height
		)
	) {
		issues.push('Required viewport missing');
	}
	for (const file of row.files) {
		issues.push(...auditFile(dir, file, { id, run, steps: row.steps }));
	}
	return issues;
}

export type AuditContext = { dir: string; run: string; capture: boolean };

export function audit(
	expected: Record<string, string>,
	results: Row[],
	context: AuditContext
): Audit {
	const { dir, run, capture } = context;
	const rows: AuditedRow[] = [];
	const problems: string[] = [];
	for (const id of Object.keys(expected)) {
		for (const [project, viewport] of Object.entries(viewports)) {
			const found = results.filter((result) => result.id === id && result.project === project);
			const row = found[0] ?? { id, project, files: [], steps: [], status: 'missing' };
			const issues = auditRow(dir, row, { id, viewport, run, capture });
			if (found.length > 1) {
				issues.unshift(`Expected one result, got ${String(found.length)}`);
			}
			if (issues.length > 0) {
				problems.push(`${id} ${project} ${issues.join(', ')}`);
			}
			rows.push({ ...row, issues });
		}
	}
	for (const result of results) {
		if (expected[result.id] === undefined || !(result.project in viewports)) {
			problems.push(`Unmapped test ${result.id} ${result.project}`);
		}
	}
	return { rows, problems };
}

function linkLabel(file: EvidenceFile) {
	if (file.description !== undefined) {
		return `${escapeHtml(file.route ?? '')} · ${escapeHtml(file.description)}`;
	}
	return file.filename.endsWith('.zip') ? 'Failure trace' : 'Failure screenshot';
}

function evidenceLinks(row: AuditedRow) {
	return row.files
		.map((file) => {
			const label = linkLabel(file);
			return `<a href="${escapeHtml(file.filename)}">${label}</a>`;
		})
		.join('');
}

function resultCell(row: AuditedRow) {
	if (row.issues.length === 0) {
		return '✓ passed';
	}
	return `☐ ${escapeHtml(row.status === 'passed' ? 'incomplete' : row.status)}`;
}

function tableRow(row: AuditedRow) {
	const error = row.error ? `<pre>${escapeHtml(row.error)}</pre>` : '';
	return `<tr data-id="${escapeHtml(row.id)}" data-project="${escapeHtml(row.project)}"><td>${escapeHtml(row.id)}</td><td>${escapeHtml(row.project)}</td><td>${resultCell(row)}</td><td>${evidenceLinks(row)}${error}</td></tr>`;
}

const style =
	'body{font:15px system-ui;color:#193d32;max-width:1050px;margin:4% auto;padding:12px;overflow-wrap:anywhere}td{padding:10px;border-bottom:1px solid #ddd}a{display:block;color:#17614b;padding:6px}pre{white-space:pre-wrap;max-width:60vw;font-size:12px}@media(max-width:650px){tr{display:grid;grid-template-columns:repeat(3,1fr)}td:last-child{grid-column:1/-1}thead{display:none}}';

export function writeReport(dir: string, result: Audit, run: string, title: string) {
	const summary = escapeHtml(result.problems.join(' · ') || 'All criteria verified');
	const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>${style}</style><h1>${escapeHtml(title)}</h1><small>${escapeHtml(run)}</small><p>${summary}</p><table><thead><tr><th>Criterion</th><th>Browser profile</th><th>Result</th><th>Route, assertion and evidence</th></tr></thead><tbody>${result.rows.map(tableRow).join('')}</tbody></table></html>`;
	fs.writeFileSync(path.join(dir, 'index.html'), page);
	for (const [, href] of page.matchAll(/href="([^"]+)"/g)) {
		if (href !== undefined && !fs.existsSync(path.join(dir, href))) {
			throw new Error(`Broken report link ${href}`);
		}
	}
}

export function summarize(rows: AuditedRow[]) {
	const criteria = new Map<
		string,
		{ id: string; issue: string; projects: Record<string, boolean> }
	>();
	const screenshots: Record<string, number> = Object.fromEntries(
		Object.keys(viewports).map((project) => [project, 0])
	);
	for (const row of rows) {
		const entry = criteria.get(row.id) ?? {
			id: row.id,
			issue: row.issue ?? 'unmapped',
			projects: {}
		};
		entry.projects[row.project] = row.issues.length === 0;
		criteria.set(row.id, entry);
		screenshots[row.project] =
			(screenshots[row.project] ?? 0) +
			row.files.filter((file) => file.description !== undefined).length;
	}
	return { criteria: [...criteria.values()], screenshots };
}
