import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { differsFromTwin } from './evidence.ts';

let dir = '';

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-twin-'));
});

afterEach(() => {
	fs.rmSync(dir, { recursive: true, force: true });
});

function shot(project: string, bytes: string) {
	const file = path.join(dir, '7', 'A-1', project, '1.png');
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, bytes);
	return pathToFileURL(file).href;
}

describe('differsFromTwin', () => {
	it('passes when phone WebKit differs from phone Chromium for the same step', () => {
		shot('phone', 'chromium pixels');
		expect(differsFromTwin(shot('webkit', 'webkit pixels'), 'webkit')).toBe(true);
	});

	it('fails when the two phone engines produced identical screenshots', () => {
		shot('phone', 'same pixels');
		expect(differsFromTwin(shot('webkit', 'same pixels'), 'webkit')).toBe(false);
		expect(differsFromTwin(shot('phone', 'same pixels'), 'phone')).toBe(false);
	});

	it('fails when the other engine has no screenshot for that step', () => {
		expect(differsFromTwin(shot('webkit', 'only webkit'), 'webkit')).toBe(false);
	});

	it('compares desktop with phone Chromium', () => {
		shot('phone', 'narrow');
		expect(differsFromTwin(shot('desktop', 'wide'), 'desktop')).toBe(true);
		expect(differsFromTwin(shot('desktop', 'narrow'), 'desktop')).toBe(false);
	});
});
