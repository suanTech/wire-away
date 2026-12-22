import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { selfRejections } from './verify-rejections.ts';
import { viewports, type Row } from './verify-report.ts';

const run = 'sha/1-abc';
const expected: Record<string, string> = { 'A-1': '7' };

let dir = '';

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-rejections-'));
});

afterEach(() => {
	fs.rmSync(dir, { recursive: true, force: true });
});

function rowsOnDisk(): Row[] {
	return Object.entries(viewports).map(([project, viewport]) => {
		const data = Buffer.alloc(200);
		data.write('PNG', 1, 'ascii');
		data.writeUInt32BE(viewport.width, 16);
		data.writeUInt32BE(viewport.height, 20);
		const filename = path.join('7', 'A-1', project, '1.png');
		fs.mkdirSync(path.join(dir, path.dirname(filename)), { recursive: true });
		fs.writeFileSync(path.join(dir, filename), data);
		return {
			id: 'A-1',
			project,
			status: 'passed',
			steps: ['A-1 · Looks right'],
			files: [
				{
					filename,
					hash: createHash('sha256').update(data).digest('hex'),
					id: 'A-1',
					description: 'Looks right',
					run,
					route: '/',
					viewport
				}
			]
		};
	});
}

describe('selfRejections', () => {
	it('confirms the audit rejects every tampered variant when capturing', () => {
		const message = selfRejections(rowsOnDisk(), expected, { dir, run, capture: true });
		expect(message).toContain('deleted screenshot');
		expect(message).toContain('stale run');
	});

	it('restores a deleted screenshot afterwards', () => {
		const rows = rowsOnDisk();
		selfRejections(rows, expected, { dir, run, capture: true });
		expect(fs.existsSync(path.join(dir, rows[0]?.files[0]?.filename ?? ''))).toBe(true);
	});

	it('skips the evidence variants when not capturing', () => {
		const bare = rowsOnDisk().map((row) => ({ ...row, files: [] }));
		const message = selfRejections(bare, expected, { dir, run, capture: false });
		expect(message).toContain('unimplemented criterion');
		expect(message).not.toContain('stale run');
	});

	it('refuses to run without any rows to attack', () => {
		expect(() => selfRejections([], expected, { dir, run, capture: true })).toThrow('No app rows');
	});
});
