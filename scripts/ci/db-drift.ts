import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const sqlFiles = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.sql'));

const work = path.relative(process.cwd(), mkdtempSync(path.join(tmpdir(), 'wa-drift-')));
try {
	cpSync('drizzle', work, { recursive: true });
	const before = new Set(sqlFiles(work));
	execFileSync(
		'pnpm',
		[
			'exec',
			'drizzle-kit',
			'generate',
			'--dialect=postgresql',
			'--schema=./src/lib/server/db/schema.ts',
			`--out=${work}`,
			'--name=drift'
		],
		{ stdio: 'inherit', env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? 'x' } }
	);
	const created = sqlFiles(work).filter((f) => !before.has(f));
	if (created.length > 0) {
		console.error(
			'schema.ts and drizzle/ disagree. Run pnpm db:generate and commit the migration.'
		);
		process.exit(1);
	}
	console.log('schema.ts and drizzle/ agree.');
} finally {
	rmSync(work, { recursive: true, force: true });
}
