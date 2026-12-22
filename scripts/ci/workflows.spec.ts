import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

function job(file: string, name: string) {
	const text = fs.readFileSync(file, 'utf8');
	const start = text.indexOf(`\n  ${name}:\n`);
	const rest = text.slice(start + 1);
	const next = rest.slice(name.length + 3).search(/\n {2}[a-z-]+:\n/);
	return next === -1 ? rest : rest.slice(0, next + name.length + 3);
}

const summaryJob = job('.github/workflows/ci.yml', 'verify-summary');

describe('verify-summary holds a write token', () => {
	it('only ever checks out the base commit', () => {
		const refs = [...summaryJob.matchAll(/^\s+ref: (.+)$/gm)].map((match) => match[1]);

		expect(refs).toStrictEqual(['${{ github.event.pull_request.base.sha }}']);
	});

	it('names the PR head only as data in HEAD_SHA, never as code to run', () => {
		const withoutData = summaryJob.replace(/^\s+HEAD_SHA: .*$/m, '');

		expect(withoutData).not.toMatch(/head\.(sha|ref)|github\.sha|github\.head_ref|refs\/pull/);
	});

	it('uses only the checkout, node and download-artifact actions', () => {
		const used = [...summaryJob.matchAll(/uses: (\S+)/g)].map((match) => match[1]);

		expect(used.sort()).toStrictEqual([
			'actions/checkout@v4',
			'actions/download-artifact@v4',
			'actions/setup-node@v4'
		]);
	});

	it('skips the write with a notice when the base has no summary writer', () => {
		expect(summaryJob).toContain('::notice::');
		expect(summaryJob).toMatch(/hashFiles|-f scripts\/ci\/pr-summary\.ts/);
	});

	it('never installs or runs anything from the downloaded artifact', () => {
		expect(summaryJob).not.toMatch(/pnpm|npm |evidence\/.*\.(ts|js|sh)/);
	});
});

describe('ci.yml', () => {
	const text = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
	const verify = job('.github/workflows/ci.yml', 'verify');

	it('gives verify the PR head sha and keeps the pushed sha otherwise', () => {
		expect(verify).toMatch(
			/HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/
		);
	});

	it('never runs on cancelled workflows through always()', () => {
		expect(text).not.toContain('always()');
	});

	it('does not hide a failed download behind continue-on-error', () => {
		expect(summaryJob).not.toContain('continue-on-error');
	});

	it('writes the block for the head sha even when verify did not run', () => {
		expect(summaryJob).toContain('!cancelled()');
		expect(summaryJob).toMatch(/HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
		expect(summaryJob).toContain('VERIFY_RESULT: ${{ needs.verify.result }}');
	});
});

describe('criteria.yml', () => {
	const text = fs.readFileSync('.github/workflows/criteria.yml', 'utf8');
	const issueJob = job('.github/workflows/criteria.yml', 'issue-criteria');

	it('also runs when an issue is edited', () => {
		expect(text).toMatch(/^ {2}issues:\n {4}types: \[edited\]/m);
	});

	it('gives the issue job read access to contents and issues only', () => {
		const permissions = issueJob.match(/permissions:\n((?: {6}\S.*\n)+)/)?.[1] ?? '';

		expect(
			permissions
				.trim()
				.split('\n')
				.map((line) => line.trim())
				.sort()
		).toStrictEqual(['contents: read', 'issues: read']);
	});

	it('checks out the default branch and never PR code', () => {
		const refs = [...issueJob.matchAll(/^\s+ref: (.+)$/gm)].map((match) => match[1]);

		expect(refs).toStrictEqual(['${{ github.event.repository.default_branch }}']);
		expect(issueJob).not.toMatch(/pull_request|head\.|github\.sha/);
	});

	it('runs only for issue events', () => {
		expect(issueJob).toContain("github.event_name == 'issues'");
	});
});
