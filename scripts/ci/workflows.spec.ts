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

	it('never names the PR head or the merge commit as code to run', () => {
		expect(summaryJob).not.toMatch(/head\.(sha|ref)|github\.sha|github\.head_ref|refs\/pull/);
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
