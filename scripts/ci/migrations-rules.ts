import { execFileSync } from 'node:child_process';

export type Change = { status: string; file: string };

const migrationFile = /^drizzle\/\d{4}_[^/]+\.sql$/;
const journal = 'drizzle/meta/_journal.json';
const marker = 'drizzle/.frozen';

function isExisting(change: Change) {
	return change.status !== 'A';
}

export function evaluate(input: { frozen: boolean; changes: Change[] }) {
	if (!input.frozen) {
		return [];
	}
	const errors: string[] = [];
	const added = input.changes.filter(
		(change) => change.status === 'A' && migrationFile.test(change.file)
	);
	if (added.length > 1) {
		errors.push(`A pull request may add at most one migration, found ${String(added.length)}.`);
	}
	for (const change of input.changes) {
		const guarded =
			change.file.startsWith('drizzle/') && change.file !== journal && change.file !== marker;
		if (guarded && isExisting(change)) {
			errors.push(`Existing migration files may not be modified or deleted: ${change.file}`);
		}
	}
	return errors;
}

function git(args: string[], cwd: string) {
	return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

export function readState(base: string, cwd: string) {
	let frozen = true;
	try {
		git(['cat-file', '-e', `${base}:${marker}`], cwd);
	} catch {
		frozen = false;
	}
	const output = git(
		['diff', '--name-status', '--no-renames', `${base}...HEAD`, '--', 'drizzle'],
		cwd
	);
	const changes = output
		.split('\n')
		.filter((line) => line !== '')
		.map((line) => {
			const [status = '', file = ''] = line.split('\t');
			return { status, file };
		});
	return { frozen, changes };
}
