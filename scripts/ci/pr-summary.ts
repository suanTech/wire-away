import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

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
		`### Browser evidence · ${summary.sha.slice(0, 7)} · run ${runId}`,
		'',
		`| Criterion | Issue | ${projectNames.join(' | ')} |`,
		`|---|---|${projectNames.map(() => '---').join('|')}|`,
		...rows,
		'',
		`Screenshots: ${counts}`,
		summary.probe.failedAsExpected
			? 'Negative control: PROBE-1 failed as expected in 3 of 3 projects.'
			: 'Negative control: PROBE-1 did not fail as expected.',
		...summary.problems.map((problem) => `Problem: ${problem}`),
		artifactUrl === ''
			? 'No evidence report was uploaded.'
			: `[Evidence report (14 days)](${artifactUrl})`,
		endMarker
	];
	return lines.join('\n');
}

function occurrences(text: string, needle: string) {
	return text.split(needle).length - 1;
}

export function upsertVerifyBlock(body: string, block: string) {
	const starts = occurrences(body, startMarker);
	const ends = occurrences(body, endMarker);
	if (starts === 0 && ends === 0) {
		return body === '' ? block : `${body}\n\n${block}`;
	}
	const from = body.indexOf(startMarker);
	const to = body.indexOf(endMarker);
	if (starts !== 1 || ends !== 1 || to < from) {
		throw new Error('The verify markers in the PR description are unbalanced or out of order');
	}
	return `${body.slice(0, from)}${block}${body.slice(to + endMarker.length)}`;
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
	const [summaryFile] = process.argv.slice(2);
	const repository = process.env.GITHUB_REPOSITORY;
	const pull = process.env.PR_NUMBER;
	if (summaryFile === undefined || repository === undefined || pull === undefined) {
		console.error(
			'Usage: GITHUB_REPOSITORY=<owner/repo> PR_NUMBER=<n> pr-summary.ts <summary.json>'
		);
		process.exit(2);
	}
	const summary = JSON.parse(fs.readFileSync(summaryFile, 'utf8')) as Summary;
	const block = renderBlock(summary, process.env.ARTIFACT_URL ?? '');
	const before = readBody(repository, pull);
	console.log(`PR description before the update:\n${before}`);
	try {
		writeBody(repository, pull, upsertVerifyBlock(before, block));
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
