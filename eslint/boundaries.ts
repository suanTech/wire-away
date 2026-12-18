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
const dbLayer = ['**/db/*', '$lib/server/db/*', String.raw`\#lib/server/db/*`];
const stores = ['**/store', '**/store.ts', '**/store.js'];
const wiring = ['**/index', '**/index.ts', '**/index.js'];
const directoryImport = String.raw`^(\.{1,2}/?|(\.{1,2}/)+(?!db/?$)[\w-]+/?|[#$]lib/server/(?!db/?$)[\w-]+/?)$`;
const sourceFiles = ['src/**/*.{ts,js,svelte}', 'eslint/**/*.ts', 'scripts/ci/**/*.{ts,js}'];
const scriptFiles = ['scripts/**/*.{ts,js,mjs,cjs}'];

type Ban = { group?: string[]; regex?: string; message: string; allowTypeImports?: boolean };

const banDriver: Ban = {
	group: driver,
	message: 'Only stores and src/lib/server/db/** may use the database driver.'
};

function banDb(allowed: string[], message: string): Ban {
	const exceptions = allowed.flatMap((file) => {
		const stem = file.replace(/\.ts$/, '');
		return [`!**/db/${stem}.ts`, `!**/db/${stem}.js`];
	});
	return { group: [...dbLayer, ...exceptions], message };
}

function banDbDirectory(message: string): Ban {
	return { regex: '(^|/)db$', message };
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
	'src/lib/server/**/store.{ts,js}',
	'src/lib/server/**/service.{ts,js}',
	'src/lib/server/*/index.{ts,js}',
	'src/lib/server/auth/auth.{ts,js}'
];

const banWiringDirectory: Ban = {
	regex: directoryImport,
	message: "Services take dependencies as arguments; don't import wiring."
};

const banWiring: Ban = {
	group: wiring,
	message: "Services take dependencies as arguments; don't import wiring."
};

export const boundaries: Linter.Config[] = [
	block(
		[...sourceFiles, ...scriptFiles],
		[
			banDriver,
			banDb([], 'Go through a service, not the database layer.'),
			banDbDirectory('Go through a service, not the database layer.'),
			banStores
		],
		layered
	),
	block(
		['src/lib/server/**/service.{ts,js}'],
		[
			banDriver,
			banWiring,
			banWiringDirectory,
			banDb([], 'Services hold rules only. Put queries in the store.'),
			banDbDirectory('Services hold rules only. Put queries in the store.'),
			{ ...banStores, allowTypeImports: true }
		]
	),
	block(
		['src/lib/server/*/index.{ts,js}'],
		[banDriver, banDb(['index.ts'], 'Wiring may only take the database from getDb().')],
		['src/lib/server/db/**']
	),
	block(
		['src/lib/server/auth/auth.{ts,js}'],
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
		['scripts/*.{ts,js,mjs,cjs}'],
		[banDriver, banDb(['client.ts'], 'Scripts may only open a client with createDb().')]
	)
];
