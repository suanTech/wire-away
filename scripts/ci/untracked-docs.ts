import { execFileSync } from 'node:child_process';

const forbidden = ['docs/plans/', 'docs/TODO.md'];

export function trackedLocalDocs(files: string[]) {
	return files.filter((file) => {
		const lower = file.toLowerCase();
		return forbidden.some((entry) =>
			entry.endsWith('/') ? lower.startsWith(entry.toLowerCase()) : lower === entry.toLowerCase()
		);
	});
}

export function listTracked(cwd: string) {
	return execFileSync('git', ['ls-files'], { cwd, encoding: 'utf8' })
		.split('\n')
		.filter((line) => line !== '');
}

if (import.meta.main) {
	const found = trackedLocalDocs(listTracked(process.cwd()));
	for (const file of found) {
		console.error(`Local-only doc is tracked: ${file}. Run: git rm --cached ${file}`);
	}
	if (found.length > 0) {
		process.exit(1);
	}
	console.log('No planning docs are tracked.');
}
