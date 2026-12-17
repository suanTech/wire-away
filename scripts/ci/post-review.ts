import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import {
	buildPlan,
	parseDiffLines,
	parseExistingComments,
	parseReview,
	replaceBlock
} from './review.ts';

function required(name: string) {
	const value = process.env[name];
	if (!value) {
		throw new Error(`${name} is not set`);
	}
	return value;
}

function gh(args: string[], input?: string) {
	const result = spawnSync('gh', args, { input, encoding: 'utf8' });
	if (result.error) {
		throw result.error;
	}
	if (result.status !== 0) {
		throw new Error(
			`gh ${args.slice(0, 3).join(' ')} failed (exit ${String(result.status)}): ${result.stderr}${result.stdout}`
		);
	}
	return result.stdout;
}

function main() {
	const reviewFile = required('REVIEW_FILE');
	const diffFile = required('DIFF_FILE');
	const existingFile = required('EXISTING_FILE');
	const repo = required('GITHUB_REPOSITORY');
	const prNumber = required('PR_NUMBER');
	const headSha = required('HEAD_SHA');

	const review = parseReview(readFileSync(reviewFile, 'utf8'));
	const plan = buildPlan(
		review,
		parseDiffLines(readFileSync(diffFile, 'utf8')),
		headSha,
		parseExistingComments(readFileSync(existingFile, 'utf8'))
	);

	const prPath = `repos/${repo}/pulls/${prNumber}`;
	if (plan.review) {
		gh(
			['api', '--method', 'POST', `${prPath}/reviews`, '--input', '-'],
			JSON.stringify(plan.review)
		);
	}
	const current = JSON.parse(gh(['api', prPath])) as { body: string | null };
	const body = replaceBlock(current.body ?? '', plan.block);
	gh(['api', '--method', 'PATCH', prPath, '--input', '-'], JSON.stringify({ body }));
	console.log(
		`Posted ${String(plan.review?.comments.length ?? 0)} inline comment(s) and updated the PR description on ${repo}#${prNumber}`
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
