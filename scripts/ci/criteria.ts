import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export type Criteria = Record<string, Record<string, string>>;

const checklistLine = /^- \[.\] \*\*([A-Z]+-\d+)\*\* (.+)$/;
const verifyBlock = /<!-- verify:start -->[\s\S]*?<!-- verify:end -->/g;

export function parseChecklist(body: string) {
	const found: Record<string, string> = {};
	for (const line of body.split(/\r?\n/)) {
		const match = checklistLine.exec(line);
		if (match?.[1] !== undefined && match[2] !== undefined) {
			found[match[1]] = match[2].trim();
		}
	}
	return found;
}

export function stripVerifyBlock(body: string) {
	return body.replace(verifyBlock, '');
}

export function linkedIssues(body: string) {
	return [...stripVerifyBlock(body).matchAll(/#(\d+)/g)].flatMap((match) => match[1] ?? []);
}

export function compareCriteria(
	issue: string,
	live: Record<string, string>,
	mirrored: Record<string, string>
) {
	const problems: string[] = [];
	for (const [id, text] of Object.entries(live)) {
		if (mirrored[id] === undefined) {
			problems.push(`#${issue}: ${id} is in the issue but not in e2e/criteria.json`);
		} else if (mirrored[id] !== text) {
			problems.push(`#${issue}: ${id} text differs between the issue and e2e/criteria.json`);
		}
	}
	for (const id of Object.keys(mirrored)) {
		if (live[id] === undefined) {
			problems.push(`#${issue}: ${id} is in e2e/criteria.json but not in the issue`);
		}
	}
	return problems;
}

export function checkIds(criteria: Criteria) {
	const owner = new Map<string, string>();
	const problems: string[] = [];
	for (const [issue, entries] of Object.entries(criteria)) {
		for (const id of Object.keys(entries)) {
			if (!/^[A-Z]+-\d+$/.test(id)) {
				problems.push(`#${issue}: ${id} is not a valid criterion ID`);
			}
			const other = owner.get(id);
			if (other !== undefined) {
				problems.push(`${id} appears in both #${other} and #${issue}`);
			}
			owner.set(id, issue);
		}
	}
	return problems;
}

export function checkCriteria(
	criteria: Criteria,
	prBody: string,
	issueBody: (issue: string) => string
) {
	const problems = checkIds(criteria);
	const issues = new Set([...Object.keys(criteria), ...linkedIssues(prBody)]);
	for (const issue of issues) {
		const live = parseChecklist(issueBody(issue));
		const mirrored = criteria[issue];
		if (mirrored !== undefined || Object.keys(live).length > 0) {
			problems.push(...compareCriteria(issue, live, mirrored ?? {}));
		}
	}
	return problems;
}

export function scopeToIssue(criteria: Criteria, issue: number): Criteria | undefined {
	const mirrored = criteria[String(issue)];
	return mirrored === undefined ? undefined : { [String(issue)]: mirrored };
}

function eventPayload() {
	const eventPath = process.env.GITHUB_EVENT_PATH;
	return eventPath === undefined
		? {}
		: (JSON.parse(fs.readFileSync(eventPath, 'utf8')) as {
				issue?: { number?: number };
				pull_request?: { body?: string | null };
			});
}

function pullRequestBody() {
	return eventPayload().pull_request?.body ?? '';
}

function fetchIssueBody(repository: string) {
	return (issue: string) =>
		execFileSync('gh', ['api', `repos/${repository}/issues/${issue}`, '--jq', '.body // ""'], {
			encoding: 'utf8'
		});
}

if (import.meta.main) {
	const repository = process.env.GITHUB_REPOSITORY;
	if (repository === undefined) {
		console.error('GITHUB_REPOSITORY is not set. Example: GITHUB_REPOSITORY=suanTech/wire-away');
		process.exit(2);
	}
	const mirror = JSON.parse(fs.readFileSync('e2e/criteria.json', 'utf8')) as Criteria;
	const edited = eventPayload().issue?.number;
	const criteria = edited === undefined ? mirror : scopeToIssue(mirror, edited);
	if (criteria === undefined) {
		console.log(`Issue #${String(edited)} is not in e2e/criteria.json; nothing to check.`);
		process.exit(0);
	}
	const problems = checkCriteria(criteria, pullRequestBody(), fetchIssueBody(repository));
	for (const problem of problems) {
		console.error(problem);
	}
	if (problems.length > 0) {
		process.exit(1);
	}
	console.log(`Criteria match their issues (${String(Object.keys(criteria).length)} issues).`);
}
