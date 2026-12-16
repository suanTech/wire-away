import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { buildPayload, parseDiffLines, parseReview } from './review.ts';

function required(name: string) {
	const value = process.env[name];
	if (!value) throw new Error(`${name} is not set`);
	return value;
}

function main() {
	const reviewFile = required('REVIEW_FILE');
	const diffFile = required('DIFF_FILE');
	const repo = required('GITHUB_REPOSITORY');
	const prNumber = required('PR_NUMBER');
	const headSha = required('HEAD_SHA');

	const review = parseReview(readFileSync(reviewFile, 'utf8'));
	const payload = buildPayload(review, parseDiffLines(readFileSync(diffFile, 'utf8')), headSha);

	const result = spawnSync(
		'gh',
		['api', '--method', 'POST', `repos/${repo}/pulls/${prNumber}/reviews`, '--input', '-'],
		{ input: JSON.stringify(payload), encoding: 'utf8' }
	);
	if (result.error) throw result.error;
	if (result.status !== 0) {
		throw new Error(
			`Posting the review failed (exit ${String(result.status)}): ${result.stderr}${result.stdout}`
		);
	}
	console.log(
		`Posted review with ${String(payload.comments.length)} inline comment(s) on ${repo}#${prNumber}`
	);
}

try {
	main();
} catch (error) {
	console.error(
		`::error title=AI review not posted::${error instanceof Error ? error.message : String(error)}`
	);
	process.exit(1);
}
