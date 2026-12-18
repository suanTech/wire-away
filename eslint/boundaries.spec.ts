import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { boundaries } from './boundaries.ts';

const linter = new Linter({ configType: 'flat', cwd: '/repo' });
const config: Linter.Config[] = [
	{
		files: ['**/*.ts'],
		languageOptions: { parser: ts.parser, sourceType: 'module' },
		plugins: { '@typescript-eslint': ts.plugin }
	},
	...boundaries
];

function violations(file: string, source: string) {
	return linter
		.verify(source, config, `/repo/${file}`)
		.map((message) => message.ruleId ?? message.message);
}

const blocked = ['@typescript-eslint/no-restricted-imports'];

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
		['scripts/invite.ts', "import { invites } from '#lib/server/db/schema.ts';"],
		['scripts/invite.ts', "import { eq } from 'drizzle-orm';"]
	])('blocks %s from %s', (file, source) => {
		expect(violations(file, source)).toStrictEqual(blocked);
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
		['scripts/invite.ts', "import { createDb } from '#lib/server/db/client.ts';"],
		['scripts/invite.ts', "import { createInviteStore } from '#lib/server/invites/store.ts';"],
		['src/lib/server/invites/service.spec.ts', "import { eq } from 'drizzle-orm';"]
	])('allows %s to use %s', (file, source) => {
		expect(violations(file, source)).toStrictEqual([]);
	});
});
