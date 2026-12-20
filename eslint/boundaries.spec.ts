import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { boundaries } from './boundaries.ts';
import importBoundaries from './rules/import-boundaries.ts';
import noDynamicImport from './rules/no-dynamic-import.ts';

const linter = new Linter({ configType: 'flat', cwd: '/repo' });
const config: Linter.Config[] = [
	{
		files: ['**/*.{ts,js,mjs}'],
		languageOptions: { parser: ts.parser, sourceType: 'module' },
		plugins: { '@typescript-eslint': ts.plugin }
	},
	{
		plugins: {
			local: {
				rules: { 'no-dynamic-import': noDynamicImport, 'import-boundaries': importBoundaries }
			}
		}
	},
	{
		files: ['src/**/*.{ts,js}', 'scripts/**/*.{ts,mjs}'],
		ignores: ['**/*.spec.ts'],
		rules: { 'local/no-dynamic-import': 'error' }
	},
	...boundaries
];

function violations(file: string, source: string) {
	return linter
		.verify(source, config, `/repo/${file}`)
		.map((message) => message.ruleId ?? message.message);
}

const blocked = ['local/import-boundaries'];
const dynamic = ['local/no-dynamic-import'];

describe('import boundaries', () => {
	it.each([
		['src/lib/server/invites/service.ts', "import { eq } from 'drizzle-orm';"],
		['src/lib/server/invites/service.ts', "import postgres from 'postgres';"],
		['src/lib/server/invites/service.ts', "import { PGlite } from '@electric-sql/pglite';"],
		['src/lib/server/invites/service.ts', "import { invites } from '#lib/server/db/schema.ts';"],
		['src/lib/server/invites/service.ts', "import type { Db } from '#lib/server/db/client.ts';"],
		['src/lib/server/invites/service.ts', "import { users } from '../db/schema.ts';"],
		['src/lib/server/invites/service.ts', "import { createInviteStore } from './store.ts';"],
		[
			'src/routes/+page.server.ts',
			"import { createInviteStore } from '#lib/server/invites/store.ts';"
		],
		['src/routes/sign-in/+page.server.ts', "import { getDb } from '#lib/server/db/index.ts';"],
		['src/routes/+page.server.ts', "import { eq } from 'drizzle-orm';"],
		[
			'src/hooks.server.ts',
			"import { createWorkshopStore } from '#lib/server/workshops/store.ts';"
		],
		['src/hooks.server.ts', "import { getDb } from '$lib/server/db';"],
		['src/lib/server/auth/guard.ts', "import { users } from '#lib/server/db/schema.ts';"],
		['src/lib/server/auth/auth.ts', "import { getDb } from '#lib/server/db/index.ts';"],
		['src/lib/server/auth/auth.ts', "import { eq } from 'drizzle-orm';"],
		[
			'src/lib/server/auth/auth.ts',
			"import { createInviteStore } from '#lib/server/invites/store.ts';"
		],
		['src/lib/server/auth/index.ts', "import { users } from '#lib/server/db/schema.ts';"],
		['src/lib/server/auth/index.ts', "import { eq } from 'drizzle-orm';"],
		['scripts/workshop-bootstrap.ts', "import { invites } from '#lib/server/db/schema.ts';"],
		['scripts/workshop-bootstrap.ts', "import { eq } from 'drizzle-orm';"],
		['src/lib/server/invites/service.ts', "import { createInviteStore } from './store.js';"],
		[
			'src/routes/+page.server.ts',
			"import { createInviteStore } from '#lib/server/invites/store.js';"
		],
		['src/lib/server/invites/service.ts', "import { users } from '../db';"],
		['src/lib/server/invites/service.ts', "import { users } from '../db/schema.js';"],
		['src/routes/+page.server.ts', "import { getDb } from '$lib/server/db/index.js';"],
		['src/lib/server/invites/service.ts', "import pg from 'pg';"],
		['src/lib/server/invites/service.ts', "import { defineConfig } from 'drizzle-kit';"],
		['src/lib/server/invites/service.ts', "import { getAuth } from '#lib/server/auth/index.ts';"],
		['src/lib/server/invites/service.ts', "import { x } from '../workshops/index.ts';"],
		['src/lib/server/invites/service.ts', "import { x } from '../auth';"],
		['src/lib/server/invites/service.ts', "import { x } from '../auth/';"],
		['src/lib/server/invites/service.ts', "import { x } from '..';"],
		['src/lib/server/invites/service.ts', "import { x } from '../';"],
		['src/lib/server/invites/service.ts', "import { x } from '../../server/auth';"],
		['src/lib/server/invites/service.ts', "import { x } from '../workshops/../auth';"],
		['src/lib/server/invites/service.ts', "import { x } from '../auth/.';"],
		['src/lib/server/invites/service.ts', "import { x } from '.././auth';"],
		['src/lib/server/invites/service.ts', "import { x } from '../../server/db/./schema.ts';"],
		['src/lib/server/invites/service.ts', "import { x } from '../workshops/../db';"],
		[
			'src/routes/+page.server.ts',
			"import { x } from '../lib/server/invites/../invites/store.ts';"
		],
		['src/lib/server/invites/service.ts', "export { x } from '../auth/index.ts';"],
		['src/lib/server/invites/service.ts', "import { x } from '#lib/server/auth';"],
		['src/lib/server/invites/service.ts', "import { x } from '$lib/server/auth';"],
		['src/routes/+page.server.js', "import { eq } from 'drizzle-orm';"],
		['scripts/foo.mjs', "import { users } from '#lib/server/db/schema.ts';"],
		['scripts/sub/x.ts', "import { eq } from 'drizzle-orm';"],
		['scripts/workshop-bootstrap.ts', "import { createDb } from '#lib/server/db/client.ts';"],
		[
			'scripts/workshop-bootstrap.ts',
			"import { createInviteStore } from '#lib/server/invites/store.ts';"
		],
		['scripts/sub/x.ts', "import { createDb } from '#lib/server/db/client.ts';"],
		['scripts/x.js', "import { createInviteStore } from '#lib/server/invites/store.ts';"],
		['src/lib/server/cli.ts', "import { users } from '#lib/server/db/schema.ts';"]
	])('blocks %s from %s', (file, source) => {
		expect(violations(file, source)).toStrictEqual(blocked);
	});

	it.each([
		['src/lib/server/invites/service.ts', "const store = await import('./store.ts');"],
		['src/routes/+page.server.ts', "import { createRequire } from 'node:module';"],
		['src/routes/+page.server.ts', "const driver = require('postgres');"],
		['src/routes/+page.server.ts', "const fs = process.getBuiltinModule('node:module');"],
		['src/routes/+page.server.ts', "const load = createRequire(import.meta.url)('drizzle-orm');"]
	])('blocks dynamic loading in %s: %s', (file, source) => {
		expect(violations(file, source)).toStrictEqual(dynamic);
	});

	it.each([
		['src/lib/server/invites/service.ts', "import type { InviteStore } from './store.ts';"],
		[
			'src/routes/+page.server.ts',
			"import { createInviteService } from '#lib/server/invites/service.ts';"
		],
		['src/lib/server/invites/store.ts', "import { eq } from 'drizzle-orm';"],
		['src/lib/server/invites/store.ts', "import { invites } from '#lib/server/db/schema.ts';"],
		['src/lib/server/db/client.ts', "import postgres from 'postgres';"],
		['src/lib/server/db/test-db.ts', "import { PGlite } from '@electric-sql/pglite';"],
		['src/lib/server/auth/auth.ts', "import { users } from '#lib/server/db/schema.ts';"],
		['src/lib/server/auth/auth.ts', "import type { Db } from '#lib/server/db/client.ts';"],
		['src/lib/server/auth/index.ts', "import { getDb } from '#lib/server/db/index.ts';"],
		[
			'src/lib/server/auth/index.ts',
			"import { createInviteStore } from '#lib/server/invites/store.ts';"
		],
		['src/lib/server/cli.ts', "import { createDb } from '#lib/server/db/client.ts';"],
		['src/lib/server/cli.ts', "import { createInviteStore } from '#lib/server/invites/store.ts';"],
		['src/lib/server/invites/service.spec.ts', "import { eq } from 'drizzle-orm';"],
		['src/lib/server/invites/service.ts', "import type { InviteStore } from './store.js';"],
		['drizzle.config.ts', "import { defineConfig } from 'drizzle-kit';"],
		['src/lib/server/auth/index.spec.ts', "const loaded = await import('./index.ts');"]
	])('allows %s to use %s', (file, source) => {
		expect(violations(file, source)).toStrictEqual([]);
	});
});
