import type { Linter } from 'eslint';

const testFiles = ['**/*.{spec,test}.{js,ts}', '**/*.cases.ts'];

const driver = [
	'drizzle-orm',
	'drizzle-orm/*',
	'drizzle-kit',
	'drizzle-kit/*',
	'postgres',
	'postgres/*',
	'postgres-js',
	'pg',
	'pg/*',
	'pg-*',
	'@neondatabase/*',
	'@electric-sql/pglite',
	'@electric-sql/pglite/*'
];

const sourceFiles = ['src/**/*.{ts,js,svelte}', 'eslint/**/*.ts', 'scripts/ci/**/*.{ts,js}'];
const scriptFiles = ['scripts/**/*.{ts,js,mjs,cjs}'];

const driverMessage = 'Only stores and src/lib/server/db/** may use the database driver.';

type Options = {
	db?: { allow: string[]; message: string };
	store?: { allowTypeImports: boolean };
	wiring?: boolean;
};

function block(files: string[], options: Options, ignores: string[] = []): Linter.Config {
	return {
		files,
		ignores: [...ignores, ...testFiles],
		rules: {
			'local/import-boundaries': [
				'error',
				{ drivers: driver, driverMessage, testOnly: true, ...options }
			]
		}
	};
}

const e2eDb = ['src/lib/server/db/schema', 'src/lib/server/db/client'];
const e2eDriverMessage = 'Only e2e/db/** may use the database driver.';

const layered = [
	'src/lib/server/db/**',
	'src/lib/server/**/store.{ts,js}',
	'src/lib/server/**/service.{ts,js}',
	'src/lib/server/*/index.{ts,js}',
	'src/lib/server/auth/auth.{ts,js}',
	'src/lib/server/cli.{ts,js}'
];

export const boundaries: Linter.Config[] = [
	{
		files: layered,
		ignores: testFiles,
		rules: { 'local/import-boundaries': ['error', { testOnly: true }] }
	},
	block(
		[...sourceFiles, ...scriptFiles],
		{
			db: { allow: [], message: 'Go through a service, not the database layer.' },
			store: { allowTypeImports: false }
		},
		layered
	),
	block(['src/lib/server/**/service.{ts,js}'], {
		db: { allow: [], message: 'Services hold rules only. Put queries in the store.' },
		store: { allowTypeImports: true },
		wiring: true
	}),
	block(
		['src/lib/server/*/index.{ts,js}'],
		{ db: { allow: ['index'], message: 'Wiring may only take the database from getDb().' } },
		['src/lib/server/db/**']
	),
	block(['src/lib/server/auth/auth.{ts,js}'], {
		db: {
			allow: ['client', 'schema'],
			message: 'Auth may use the db client and schema only for the Better Auth adapter.'
		},
		store: { allowTypeImports: false }
	}),
	block(['src/lib/server/cli.{ts,js}'], {
		db: { allow: ['client'], message: 'The CLI wiring may only open a client with createDb().' }
	}),
	block(['scripts/**/*.{ts,js,mjs,cjs}'], {
		db: { allow: [], message: 'Scripts call the CLI wiring in src/lib/server/cli.ts only.' },
		store: { allowTypeImports: false }
	}),
	{
		files: ['e2e/**/*.ts'],
		ignores: ['e2e/db/**'],
		rules: {
			'local/import-boundaries': [
				'error',
				{ drivers: driver, driverMessage: e2eDriverMessage, isolated: { allow: [] } }
			]
		}
	},
	{
		files: ['e2e/db/**/*.ts'],
		rules: { 'local/import-boundaries': ['error', { isolated: { allow: e2eDb } }] }
	}
];
