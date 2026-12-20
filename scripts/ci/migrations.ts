import { evaluate, readState } from './migrations-rules.ts';

const base = process.env.MIGRATIONS_BASE;
if (!base) {
	console.log('MIGRATIONS_BASE is not set, so this is not a pull request. Nothing to check.');
	process.exit(0);
}

const state = readState(base, process.cwd());
if (!state.frozen) {
	console.log(`Migrations are not frozen on ${base} (no drizzle/.frozen). Skipping.`);
	process.exit(0);
}

const errors = evaluate(state);
for (const error of errors) {
	console.error(error);
}
if (errors.length > 0) {
	process.exit(1);
}
console.log('Migrations are frozen and this pull request respects that.');
