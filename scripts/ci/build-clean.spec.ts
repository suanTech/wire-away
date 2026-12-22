import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findInText, scanDirectory, sentinels, verdict } from './build-clean.ts';

const dirs: string[] = [];

function fixture(files: Record<string, string>) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-clean-'));
	dirs.push(dir);
	for (const [name, content] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
		fs.writeFileSync(path.join(dir, name), content);
	}
	return dir;
}

afterEach(() => {
	for (const dir of dirs.splice(0)) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe('findInText', () => {
	it('reports every sentinel it contains', () => {
		for (const sentinel of sentinels) {
			expect(findInText(`before ${sentinel} after`)).toContain(sentinel);
		}
	});

	it('reports nothing for ordinary code', () => {
		expect(findInText('export const a = 1; const re = /x/;')).toStrictEqual([]);
	});

	it('reports a Resend-style key and a Google client secret', () => {
		expect(findInText('key=re_abcdefghijklmnopqrstuvwx')).toStrictEqual([
			're_abcdefghijklmnopqrstuvwx'
		]);
		expect(findInText('GOCSPX-abcdefghij_klmn')).toStrictEqual(['GOCSPX-abcdefghij_klmn']);
	});

	it('ignores short look-alikes of those keys', () => {
		expect(findInText('are_ready re_short GOCSPX-x')).toStrictEqual([]);
	});
});

describe('scanDirectory', () => {
	it('is empty for a clean tree', () => {
		expect(scanDirectory(fixture({ 'index.js': 'ok', 'chunks/a.js': 'fine' }))).toStrictEqual([]);
	});

	it('finds a sentinel in a nested file and names it relative to the directory', () => {
		const dir = fixture({ 'index.js': 'ok', 'server/chunks/a.js': 'x mail_captured y' });

		expect(scanDirectory(dir)).toStrictEqual([
			{ file: path.join('server', 'chunks', 'a.js'), match: 'mail_captured' }
		]);
	});

	it('scans source maps and binary-looking files too', () => {
		const dir = fixture({ 'a.js.map': '{"sources":["../../e2e/app/x.ts"]}' });

		expect(scanDirectory(dir).map((finding) => finding.match)).toContain('/e2e/');
	});

	it('finds nothing in an empty directory', () => {
		expect(scanDirectory(fixture({}))).toStrictEqual([]);
	});
});

describe('verdict', () => {
	const hit = { file: 'a.js', match: 'mail_captured' };

	it('passes a clean production build and fails one with findings', () => {
		expect(verdict([], undefined)).toBe(true);
		expect(verdict([hit], undefined)).toBe(false);
	});

	it('requires the expected sentinel when one is named', () => {
		expect(verdict([hit], 'mail_captured')).toBe(true);
		expect(verdict([], 'mail_captured')).toBe(false);
		expect(verdict([{ file: 'a.js', match: '/e2e/' }], 'mail_captured')).toBe(false);
	});
});
