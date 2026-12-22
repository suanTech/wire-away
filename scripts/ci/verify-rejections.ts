import fs from 'node:fs';
import path from 'node:path';
import { audit, type Audit, type AuditContext, type Row } from './verify-report.ts';

function withoutScreenshot(
	file: string,
	rows: Row[],
	expected: Record<string, string>,
	context: AuditContext
) {
	const image = path.join(context.dir, file);
	const bytes = fs.readFileSync(image);
	fs.unlinkSync(image);
	try {
		return audit(expected, rows, context);
	} finally {
		fs.writeFileSync(image, bytes);
	}
}

export function selfRejections(
	rows: Row[],
	expected: Record<string, string>,
	context: AuditContext
) {
	const first = rows[0];
	if (first === undefined) {
		throw new Error('No app rows to attack');
	}
	const checks: [string, Audit][] = [
		['unimplemented criterion', audit({ ...expected, 'NEW-1': 'new' }, rows, context)],
		['skipped step', audit(expected, [{ ...first, status: 'skipped' }, ...rows.slice(1)], context)]
	];
	const shot = rows.find((row) => row.files.length > 0)?.files[0]?.filename;
	if (context.capture) {
		checks.push(
			['stale run', audit(expected, rows, { ...context, run: `${context.run}stale` })],
			[
				'attachments in a run that should have none',
				audit(expected, rows, { ...context, capture: false })
			]
		);
		if (shot !== undefined) {
			checks.push(['deleted screenshot', withoutScreenshot(shot, rows, expected, context)]);
		}
	}
	for (const [label, result] of checks) {
		if (result.problems.length === 0) {
			throw new Error(`The audit accepted: ${label}`);
		}
	}
	return `rejected ${checks.map(([label]) => label).join(', ')}`;
}
