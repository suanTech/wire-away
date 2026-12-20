import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { evaluate, readState } from './migrations-rules.ts';

const added = (file: string) => ({ status: 'A', file });
const modified = (file: string) => ({ status: 'M', file });
const deleted = (file: string) => ({ status: 'D', file });

describe('evaluate', () => {
	it('allows anything while migrations are not frozen', () => {
		const changes = [modified('drizzle/0000_init.sql'), deleted('drizzle/meta/0000_snapshot.json')];

		expect(evaluate({ frozen: false, changes })).toStrictEqual([]);
	});

	it('allows no migration changes and a single new migration with its snapshot and journal', () => {
		expect(evaluate({ frozen: true, changes: [] })).toStrictEqual([]);
		expect(
			evaluate({
				frozen: true,
				changes: [
					added('drizzle/0001_next.sql'),
					added('drizzle/meta/0001_snapshot.json'),
					modified('drizzle/meta/_journal.json')
				]
			})
		).toStrictEqual([]);
	});

	it('refuses two new migrations', () => {
		const errors = evaluate({
			frozen: true,
			changes: [added('drizzle/0001_a.sql'), added('drizzle/0002_b.sql')]
		});

		expect(errors).toStrictEqual(['A pull request may add at most one migration, found 2.']);
	});

	it.each([
		['modifies a migration', modified('drizzle/0000_init.sql')],
		['deletes a migration', deleted('drizzle/0000_init.sql')],
		['modifies a snapshot', modified('drizzle/meta/0000_snapshot.json')],
		['deletes a snapshot', deleted('drizzle/meta/0000_snapshot.json')]
	])('refuses a pull request that %s', (_label, change) => {
		expect(evaluate({ frozen: true, changes: [change] })).toStrictEqual([
			`Existing migration files may not be modified or deleted: ${change.file}`
		]);
	});

	it('ignores the freeze marker itself', () => {
		expect(evaluate({ frozen: true, changes: [deleted('drizzle/.frozen')] })).toStrictEqual([]);
	});
});

describe('readState in a real repository', () => {
	let dir: string | undefined;

	afterEach(() => {
		if (dir) {
			fs.rmSync(dir, { recursive: true, force: true });
		}
		dir = undefined;
	});

	function run(args: string[]) {
		return execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
	}

	function write(file: string, content: string) {
		const target = path.join(dir ?? '', file);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, content);
	}

	function commit(message: string) {
		run(['add', '-A']);
		run(['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', message]);
	}

	function repo(frozen: boolean) {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-migrations-'));
		run(['init', '-q', '-b', 'main']);
		write('drizzle/0000_init.sql', 'select 1;');
		write('drizzle/meta/_journal.json', '{}');
		if (frozen) {
			write('drizzle/.frozen', '');
		}
		commit('base');
		run(['checkout', '-q', '-b', 'feature']);
		return dir;
	}

	it('enforces the rules when the base branch has the marker', () => {
		const cwd = repo(true);
		write('drizzle/0000_init.sql', 'select 2;');
		write('drizzle/0001_a.sql', 'select 3;');
		write('drizzle/0002_b.sql', 'select 4;');
		commit('change');

		const state = readState('main', cwd);

		expect(state.frozen).toBe(true);
		expect(evaluate(state)).toStrictEqual([
			'A pull request may add at most one migration, found 2.',
			'Existing migration files may not be modified or deleted: drizzle/0000_init.sql'
		]);
	});

	it('does nothing when the base branch has no marker, even if the branch adds one', () => {
		const cwd = repo(false);
		write('drizzle/0000_init.sql', 'select 2;');
		write('drizzle/.frozen', '');
		commit('change');

		const state = readState('main', cwd);

		expect(state.frozen).toBe(false);
		expect(evaluate(state)).toStrictEqual([]);
	});

	it('cannot be bypassed by deleting the marker in the same pull request', () => {
		const cwd = repo(true);
		write('drizzle/0000_init.sql', 'select 2;');
		fs.rmSync(path.join(cwd, 'drizzle/.frozen'));
		commit('change');

		const state = readState('main', cwd);

		expect(state.frozen).toBe(true);
		expect(evaluate(state)).toStrictEqual([
			'Existing migration files may not be modified or deleted: drizzle/0000_init.sql'
		]);
	});

	it('passes a pull request that adds one migration', () => {
		const cwd = repo(true);
		write('drizzle/0001_a.sql', 'select 3;');
		commit('change');

		expect(evaluate(readState('main', cwd))).toStrictEqual([]);
	});
});
