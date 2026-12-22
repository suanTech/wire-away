import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const startMarker = '<!-- verify:start -->';
export const endMarker = '<!-- verify:end -->';

const viewports = {
	phone: '390×844',
	desktop: '1360×900',
	webkit: '390×844'
} as const;

type Project = keyof typeof viewports;

export type Summary = {
	ok: boolean;
	run: string;
	sha: string;
	problems: string[];
	criteria: { id: string; issue: string; projects: Record<Project, boolean> }[];
	screenshots: Record<Project, number>;
	probe: { failedAsExpected: boolean };
};

const projectNames = Object.keys(viewports) as Project[];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, field: string, pattern?: RegExp) {
	if (typeof value !== 'string' || (pattern !== undefined && !pattern.test(value))) {
		throw new Error(`summary.json: ${field} is missing or malformed`);
	}
	return value;
}

function count(value: unknown, field: string) {
	if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
		throw new Error(`summary.json: ${field} is missing or malformed`);
	}
	return value;
}

function list(value: unknown, field: string) {
	if (!Array.isArray(value)) {
		throw new Error(`summary.json: ${field} is missing or malformed`);
	}
	return value as unknown[];
}

function record(value: unknown, field: string) {
	if (!isRecord(value)) {
		throw new Error(`summary.json: ${field} is missing or malformed`);
	}
	return value;
}

function flag(value: unknown, field: string) {
	if (typeof value !== 'boolean') {
		throw new Error(`summary.json: ${field} is missing or malformed`);
	}
	return value;
}

export function parseSummary(raw: unknown): Summary {
	const root = record(raw, 'the document');
	const screenshots = record(root.screenshots, 'screenshots');
	return {
		ok: flag(root.ok, 'ok'),
		run: text(root.run, 'run', /^[0-9a-f]{7,40}\/[A-Za-z0-9-]{1,80}$/),
		sha: text(root.sha, 'sha', /^[0-9a-f]{7,40}$/),
		problems: list(root.problems, 'problems').map((problem) => text(problem, 'a problem')),
		criteria: list(root.criteria, 'criteria').map((entry) => {
			const row = record(entry, 'a criterion');
			const projects = record(row.projects, 'a criterion projects');
			return {
				id: text(row.id, 'a criterion id', /^[A-Z]+-\d+$/),
				issue: text(row.issue, 'a criterion issue', /^\d+$/),
				projects: {
					phone: flag(projects.phone, 'phone'),
					desktop: flag(projects.desktop, 'desktop'),
					webkit: flag(projects.webkit, 'webkit')
				}
			};
		}),
		screenshots: {
			phone: count(screenshots.phone, 'screenshots.phone'),
			desktop: count(screenshots.desktop, 'screenshots.desktop'),
			webkit: count(screenshots.webkit, 'screenshots.webkit')
		},
		probe: { failedAsExpected: flag(record(root.probe, 'probe').failedAsExpected, 'probe') }
	};
}

function plain(value: string) {
	return value
		.replace(/[\r\n]+/g, ' ')
		.replace(/[<>|`]/g, (char) => `&#${String(char.charCodeAt(0))};`);
}

function mark(passed: boolean) {
	return passed ? '✅' : '❌';
}

export function renderBlock(summary: Summary, artifactUrl: string) {
	const runId = summary.run.split('/').pop()?.split('-')[0] ?? summary.run;
	const rows = summary.criteria.map(
		(row) =>
			`| ${row.id} | #${row.issue} | ${projectNames.map((name) => mark(row.projects[name])).join(' | ')} |`
	);
	const counts = projectNames
		.map((name) => `${name} ${viewports[name]}: ${String(summary.screenshots[name])}`)
		.join(' · ');
	const lines = [
		startMarker,
		`### ${mark(summary.ok)} Browser evidence · ${summary.sha.slice(0, 7)} · run ${runId}`,
		'',
		`| Criterion | Issue | ${projectNames.join(' | ')} |`,
		`|---|---|${projectNames.map(() => '---').join('|')}|`,
		...rows,
		'',
		`Screenshots: ${counts}`,
		summary.probe.failedAsExpected
			? 'Negative controls: every probe failed as expected in 3 of 3 projects.'
			: 'Negative controls: a probe did not fail as expected.',
		...summary.problems.map((problem) => `Problem: ${plain(problem)}`),
		artifactUrl === ''
			? 'No evidence report was uploaded.'
			: `[Evidence report (14 days)](${artifactUrl})`,
		endMarker
	];
	return lines.join('\n');
}

const shaPattern = /^[0-9a-f]{40}$/;
const verifyResults = new Set(['success', 'failure', 'cancelled', 'skipped']);

export function renderNoEvidence(sha: string, reason: string) {
	return [
		startMarker,
		`### ❌ Browser evidence · no evidence for ${sha.slice(0, 7)}`,
		'',
		plain(reason),
		endMarker
	].join('\n');
}

function summaryPaths(dir: string, sha: string) {
	const shaDir = path.join(dir, sha);
	if (!fs.existsSync(shaDir)) {
		return [];
	}
	return fs
		.readdirSync(shaDir)
		.map((run) => path.join(shaDir, run, 'summary.json'))
		.filter((file) => fs.lstatSync(file, { throwIfNoEntry: false })?.isFile() === true);
}

export function buildBlock(
	dir: string,
	headSha: string,
	artifactUrl: string,
	verifyResult: string
) {
	if (!shaPattern.test(headSha)) {
		throw new Error('HEAD_SHA must be a 40-character commit sha');
	}
	const result = verifyResults.has(verifyResult) ? verifyResult : 'unknown';
	const [file] = summaryPaths(dir, headSha);
	if (file === undefined) {
		return renderNoEvidence(
			headSha,
			`The verify job ${result === 'skipped' ? 'was skipped' : `ended as ${result}`} and uploaded no summary for this commit. Any earlier table no longer applies.`
		);
	}
	try {
		const summary = parseSummary(JSON.parse(fs.readFileSync(file, 'utf8')));
		if (summary.sha !== headSha) {
			throw new Error('summary.json: sha does not match the commit');
		}
		return renderBlock(summary, artifactUrl);
	} catch (error) {
		return renderNoEvidence(
			headSha,
			`The uploaded summary could not be used: ${error instanceof Error ? error.message : String(error)}`
		);
	}
}

function markerLines(body: string, marker: string) {
	const pattern = new RegExp(`^${marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\r?$`, 'gm');
	return [...body.matchAll(pattern)].map((match) => match.index);
}

export function upsertVerifyBlock(body: string, block: string) {
	const starts = markerLines(body, startMarker);
	const ends = markerLines(body, endMarker);
	const [from] = starts;
	const [to] = ends;
	if (from === undefined && to === undefined) {
		return body === '' ? block : `${body}\n\n${block}`;
	}
	if (
		starts.length !== 1 ||
		ends.length !== 1 ||
		from === undefined ||
		to === undefined ||
		to < from
	) {
		throw new Error(
			'The verify markers in the PR description are unbalanced or out of order. Put each verify marker alone on its own line, with one start line before one end line, or delete both.'
		);
	}
	return `${body.slice(0, from)}${block}${body.slice(to + endMarker.length)}`;
}

export function applyBlock(read: () => string, write: (body: string) => void, block: string) {
	for (let attempt = 0; attempt < 2; attempt++) {
		const before = read();
		const latest = read();
		if (upsertVerifyBlock(latest, '') === upsertVerifyBlock(before, '')) {
			write(upsertVerifyBlock(latest, block));
			return;
		}
	}
	throw new Error('The PR description kept changing while the verify block was being written');
}

function readBody(repository: string, pull: string) {
	return execFileSync('gh', ['api', `repos/${repository}/pulls/${pull}`, '--jq', '.body // ""'], {
		encoding: 'utf8'
	}).replace(/\n$/, '');
}

function writeBody(repository: string, pull: string, body: string) {
	execFileSync('gh', ['api', '-X', 'PATCH', `repos/${repository}/pulls/${pull}`, '--input', '-'], {
		input: JSON.stringify({ body }),
		stdio: ['pipe', 'inherit', 'inherit']
	});
}

if (import.meta.main) {
	const [evidenceDir] = process.argv.slice(2);
	const repository = process.env.GITHUB_REPOSITORY;
	const pull = process.env.PR_NUMBER;
	const headSha = process.env.HEAD_SHA;
	if (
		evidenceDir === undefined ||
		repository === undefined ||
		pull === undefined ||
		headSha === undefined
	) {
		console.error(
			'Usage: GITHUB_REPOSITORY=<owner/repo> PR_NUMBER=<n> HEAD_SHA=<sha> pr-summary.ts <evidence-dir>'
		);
		process.exit(2);
	}
	const block = buildBlock(
		evidenceDir,
		headSha,
		process.env.ARTIFACT_URL ?? '',
		process.env.VERIFY_RESULT ?? ''
	);
	let latest = '';
	try {
		applyBlock(
			() => {
				latest = readBody(repository, pull);
				return latest;
			},
			(body) => {
				console.log(`PR description before the update:\n${latest}`);
				writeBody(repository, pull, body);
			},
			block
		);
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
