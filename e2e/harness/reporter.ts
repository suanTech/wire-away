import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { proofDir, proofMap } from '../env.ts';

type EvidenceFile = { filename: string; hash: string };

type Row = {
	id: string;
	issue: string;
	project: string;
	status: string;
	error: string;
	files: EvidenceFile[];
	steps: string[];
};

function attachmentBytes(attachment: TestResult['attachments'][number]) {
	if (attachment.body !== undefined) {
		return attachment.body;
	}
	return attachment.path === undefined ? undefined : fs.readFileSync(attachment.path);
}

function collectFiles(result: TestResult, prefix: string) {
	const files: EvidenceFile[] = [];
	for (const attachment of result.attachments) {
		const isStep = attachment.name.startsWith('proof-');
		const bytes = attachmentBytes(attachment);
		if ((!isStep && !['screenshot', 'trace'].includes(attachment.name)) || bytes === undefined) {
			continue;
		}
		const meta = result.annotations.find((annotation) => annotation.type === attachment.name);
		const extension = attachment.name === 'trace' ? '.zip' : '.png';
		const filename = path.join(prefix, `${String(files.length + 1)}${extension}`);
		fs.mkdirSync(path.join(proofDir, prefix), { recursive: true });
		fs.writeFileSync(path.join(proofDir, filename), bytes);
		const proof: object =
			isStep && meta?.description !== undefined ? (JSON.parse(meta.description) as object) : {};
		files.push({ filename, hash: createHash('sha256').update(bytes).digest('hex'), ...proof });
	}
	return files;
}

export default class EvidenceReporter implements Reporter {
	rows: Row[] = [];
	errors: string[] = [];

	onError(error: { message?: string }) {
		this.errors.push(error.message ?? 'Unknown reporter error');
	}

	onTestEnd(test: TestCase, result: TestResult) {
		const id = test.title.split(' ')[0] ?? test.title;
		const project = test.parent.project()?.name ?? 'unknown';
		const issue = proofMap[id] ?? 'unmapped';
		const prefix = path.join(issue, id.replace(/[^A-Z0-9-]/g, '_'), project);
		const error = result.errors.map((item) => item.message ?? '').join('\n');
		if (error !== '') {
			const expected = id === 'PROBE-1' && error.includes('KNOWN_BAD_PROBE');
			process.stdout.write(
				`${expected ? `Expected negative control recorded for ${project}` : error}\n`
			);
		}
		this.rows.push({
			id,
			issue,
			project,
			status: result.status,
			error,
			files: collectFiles(result, prefix),
			steps: result.steps.filter((step) => step.category === 'test.step').map((step) => step.title)
		});
	}

	onEnd(result: FullResult) {
		fs.writeFileSync(
			path.join(proofDir, 'results.json'),
			JSON.stringify({ status: result.status, rows: this.rows, errors: this.errors }, null, 2)
		);
	}
}
