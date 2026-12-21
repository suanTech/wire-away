import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { listTracked, trackedLocalDocs } from './untracked-docs.ts';

describe('trackedLocalDocs', () => {
	it('flags anything under docs/plans and docs/TODO.md', () => {
		expect(
			trackedLocalDocs([
				'README.md',
				'docs/MVP.md',
				'docs/plans/a.md',
				'docs/plans/nested/b.md',
				'docs/TODO.md'
			])
		).toStrictEqual(['docs/plans/a.md', 'docs/plans/nested/b.md', 'docs/TODO.md']);
	});

	it('matches paths case-insensitively', () => {
		expect(trackedLocalDocs(['Docs/Plans/a.md', 'docs/PLANS/b.md', 'DOCS/todo.MD'])).toStrictEqual([
			'Docs/Plans/a.md',
			'docs/PLANS/b.md',
			'DOCS/todo.MD'
		]);
	});

	it('leaves other docs alone', () => {
		expect(
			trackedLocalDocs(['docs/INFRASTRUCTURE.md', 'docs/plans.md', 'docs/TODO.md.bak'])
		).toStrictEqual([]);
	});
});

describe('with a real repository', () => {
	let dir = '';

	afterEach(() => {
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('catches a plan that was forced past .gitignore', () => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-docs-'));
		const run = (args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
		run(['init', '-q']);
		fs.writeFileSync(path.join(dir, '.gitignore'), 'docs/plans/\ndocs/TODO.md\n');
		fs.mkdirSync(path.join(dir, 'docs/plans'), { recursive: true });
		fs.writeFileSync(path.join(dir, 'docs/plans/x.md'), 'plan');
		fs.writeFileSync(path.join(dir, 'docs/TODO.md'), 'todo');
		run(['add', '-A']);

		expect(trackedLocalDocs(listTracked(dir))).toStrictEqual([]);

		run(['add', '-f', 'docs/plans/x.md', 'docs/TODO.md']);

		expect(trackedLocalDocs(listTracked(dir))).toStrictEqual(['docs/TODO.md', 'docs/plans/x.md']);
	});
});
