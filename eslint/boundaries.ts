import type { Linter } from 'eslint';

const testFiles = ['**/*.{spec,test}.{js,ts}'];

const driver = [
	'drizzle-orm',
	'drizzle-orm/*',
	'postgres',
	'postgres/*',
	'@electric-sql/pglite',
	'@electric-sql/pglite/*'
];
const dbLayer = ['**/db/*', '$lib/server/db'];
const stores = ['**/store', '**/store.ts'];

type Ban = { group: string[]; message: string; allowTypeImports?: boolean };

const banDriver: Ban = {
	group: driver,
	message: 'Only stores and src/lib/server/db/** may use the database driver.'
};

function banDb(allowed: string[], message: string): Ban {
	return { group: [...dbLayer, ...allowed.map((file) => `!**/db/${file}`)], message };
}

const banStores: Ban = {
	group: stores,
	message: 'Call a service instead of a store.'
};

function block(files: string[], bans: Ban[], ignores: string[] = []): Linter.Config {
	return {
		files,
		ignores: [...ignores, ...testFiles],
		rules: {
			'@typescript-eslint/no-restricted-imports': ['error', { patterns: bans }]
		}
	};
}

const layered = [
	'src/lib/server/db/**',
	'src/lib/server/**/store.ts',
	'src/lib/server/**/service.ts',
	'src/lib/server/*/index.ts',
	'src/lib/server/auth/auth.ts'
];

export const boundaries: Linter.Config[] = [
	block(
		['src/**/*.{ts,svelte}', 'eslint/**/*.ts', 'scripts/ci/**/*.ts'],
		[banDriver, banDb([], 'Go through a service, not the database layer.'), banStores],
		layered
	),
	block(
		['src/lib/server/**/service.ts'],
		[
			banDriver,
			banDb([], 'Services hold rules only. Put queries in the store.'),
			{ ...banStores, allowTypeImports: true }
		]
	),
	block(
		['src/lib/server/*/index.ts'],
		[banDriver, banDb(['index.ts'], 'Wiring may only take the database from getDb().')],
		['src/lib/server/db/**']
	),
	block(
		['src/lib/server/auth/auth.ts'],
		[
			banDriver,
			banDb(
				['client.ts', 'schema.ts'],
				'Auth may use the db client and schema only for the Better Auth adapter.'
			),
			banStores
		]
	),
	block(
		['scripts/*.ts'],
		[banDriver, banDb(['client.ts'], 'Scripts may only open a client with createDb().')]
	)
];
