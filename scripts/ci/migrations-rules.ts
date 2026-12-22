import { execFileSync } from 'node:child_process';

export type Change = { status: string; file: string };
type Versions = { before: string | undefined; after: string | undefined };
export type State = {
	frozen: boolean;
	changes: Change[];
	journal?: Versions;
	config?: Versions;
};

const migrationFile = /^drizzle\/.+\.sql$/;
const journalPath = 'drizzle/meta/_journal.json';
const markerPath = 'drizzle/.frozen';
const configPath = 'drizzle.config.ts';

function journalErrors(journal: Versions | undefined) {
	if (!journal || journal.before === undefined) {
		return [];
	}
	if (journal.after === undefined) {
		return ['The migration journal may not be deleted.'];
	}
	try {
		const before = JSON.parse(journal.before) as { entries?: unknown[] } & Record<string, unknown>;
		const after = JSON.parse(journal.after) as { entries?: unknown[] } & Record<string, unknown>;
		const { entries: oldEntries = [], ...oldRest } = before;
		const { entries: newEntries = [], ...newRest } = after;
		const kept = newEntries.slice(0, oldEntries.length);
		if (
			JSON.stringify(oldRest) !== JSON.stringify(newRest) ||
			JSON.stringify(kept) !== JSON.stringify(oldEntries)
		) {
			return ['Existing entries in the migration journal may not be edited, only appended to.'];
		}
		return [];
	} catch {
		return ['The migration journal could not be read as JSON.'];
	}
}

function outOf(source: string | undefined) {
	return source?.match(/\bout\s*:\s*(['"`])([^'"`]*)\1/)?.[2];
}

function configErrors(config: Versions | undefined) {
	if (!config || config.before === undefined) {
		return [];
	}
	if (outOf(config.before) !== outOf(config.after)) {
		return ['drizzle.config.ts may not change the migrations output directory (out).'];
	}
	return [];
}

export function evaluate(input: State) {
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
		if (change.file === markerPath && change.status !== 'A') {
			errors.push('The migrations freeze marker drizzle/.frozen may not be changed or deleted.');
		} else if (
			change.file.startsWith('drizzle/') &&
			change.file !== journalPath &&
			change.file !== markerPath &&
			change.status !== 'A'
		) {
			errors.push(`Existing migration files may not be modified or deleted: ${change.file}`);
		}
	}
	return [...errors, ...journalErrors(input.journal), ...configErrors(input.config)];
}

function git(args: string[], cwd: string) {
	return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function show(ref: string, file: string, cwd: string) {
	try {
		return git(['show', `${ref}:${file}`], cwd);
	} catch {
		return undefined;
	}
}

function exists(ref: string, file: string, cwd: string) {
	try {
		git(['cat-file', '-e', `${ref}:${file}`], cwd);
		return true;
	} catch {
		return false;
	}
}

export function readState(base: string, cwd: string): State {
	const frozen = exists(base, markerPath, cwd);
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
	return {
		frozen,
		changes,
		journal: { before: show(base, journalPath, cwd), after: show('HEAD', journalPath, cwd) },
		config: { before: show(base, configPath, cwd), after: show('HEAD', configPath, cwd) }
	};
}
