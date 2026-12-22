import { Linter } from 'eslint';
import svelteParser from 'svelte-eslint-parser';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { restrictions } from './restrictions.ts';

const linter = new Linter({ configType: 'flat', cwd: '/repo' });
const config: Linter.Config[] = [
	{
		files: ['**/*.{ts,js}'],
		languageOptions: { parser: ts.parser, sourceType: 'module' }
	},
	{
		files: ['**/*.svelte'],
		languageOptions: { parser: svelteParser, parserOptions: { parser: ts.parser } }
	},
	{ rules: { 'no-console': 'error' } },
	...restrictions,
	{ files: ['**/*.spec.ts'], rules: { 'no-restricted-syntax': 'off' } }
];

function violations(file: string, source: string) {
	return linter
		.verify(source, config, `/repo/${file}`)
		.map((message) => message.ruleId ?? message.message);
}

const flagged = ['no-restricted-syntax'];
const consoleFlagged = ['no-console'];

describe('restricted syntax', () => {
	it.each([
		['src/routes/+page.server.ts', 'invites.removeMember(a, b);'],
		['src/routes/+page.server.ts', 'invites.removeMemberByEmail(a, b);'],
		['src/routes/+page.server.ts', 'const { removeMember } = invites;'],
		['src/routes/+page.svelte', '<script>invites.removeMember(a, b);</script>'],
		['src/hooks.server.ts', 'invites.removeMember(a, b);'],
		['scripts/x.ts', 'invites.removeMemberByEmail(a, b);'],
		['scripts/x.ts', 'invites.invite(actor, input);'],
		['scripts/x.ts', 'const { invite } = invites;'],
		['scripts/x.ts', "invites['inv' + 'ite'](actor, input);"],
		['scripts/x.mjs', 'invites.removeMember(a, b);'],
		['scripts/sub/x.js', 'invites.membersOf(a);'],
		['scripts/x.ts', "import { createDb } from '#lib/server/db/client.ts';"],
		['scripts/x.ts', "import { createInviteStore } from '#lib/server/invites/store.ts';"],
		['scripts/x.ts', "import { createInviteService } from '#lib/server/invites/service.ts';"],
		['scripts/x.ts', "import { createInviteStore } from '../src/lib/server/invites/store.ts';"],
		['scripts/x.ts', "export { createDb } from '#lib/server/db/client.ts';"],
		['scripts/x.ts', 'invites.membersOf(actor);'],
		['src/routes/+page.server.ts', 'const body = await request.formData();'],
		['src/routes/sign-in/+page.server.ts', 'const body = await event.request.formData();'],
		['vite.config.ts', 'export default { kit: { csrf: { checkOrigin: false } } };'],
		['vite.config.ts', 'export default { csrf: false };'],
		['vite.config.ts', "export default { kit: { 'csrf': false } };"],
		['vite.config.ts', "export default { kit: { ['csrf']: false } };"],
		['vite.config.ts', 'export default { kit: { [name]: false } };'],
		['vite.config.ts', "export default { kit: { [`cs${'rf'}`]: false } };"],
		['vite.config.ts', 'options.kit.csrf = { checkOrigin: false };'],
		['vite.config.ts', 'options.kit.csrf = false;'],
		['vite.config.ts', "options.kit['csrf'] = false;"],
		['svelte.config.js', 'export default { kit: { csrf: { trustedOrigins: ["*"] } } };'],
		['src/lib/ui/Button.svelte', '<script>let { class: extra } = $props();</script>'],
		['src/lib/ui/Button.svelte', '<script>let { style, variant } = $props();</script>'],
		['src/lib/server/auth/actor.ts', 'const a = process.env.X;'],
		['src/lib/server/x.ts', 'const a = process.env.X;'],
		['src/routes/+page.server.ts', 'const a = process.env.X;'],
		['scripts/ci/verify.ts', "import { x } from '#lib/server/cli.ts';"],
		['scripts/ci/verify.ts', "import postgres from 'postgres';"],
		['scripts/ci/verify.ts', "import { x } from '../../e2e/env.ts';"],
		['scripts/ci/verify.ts', "import { x } from 'zod';"],
		['scripts/ci/verify.ts', "import { x } from './sub/other.ts';"],
		['src/lib/server/mail/index.ts', "import { capture } from './capture.ts';"],
		['src/lib/server/mail/index.ts', "import { capture } from './capture';"],
		['src/lib/server/mail/index.ts', "import { capture } from '../mail/capture.js';"],
		['src/lib/server/mail/index.ts', 'const a = process.env.X;'],
		['vite.config.ts', "export default { resolve: { alias: { a: './e2e/app/a.ts' } } };"],
		[
			'vite.config.ts',
			"export default ({ mode }) => ({ resolve: { alias: { a: './e2e/app/a.ts' } } });"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'production' ? { resolve: { alias: { a: './e2e/app/a.ts' } } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? {} : { resolve: { alias: { a: './e2e/app/a.ts' } } });"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { alias: { a: './src/a.ts' } } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { alias: { a: target } } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { alias: [{ find: 'a', replacement: './e2e/app/a.ts' }] } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { alias: { a: './e2e/app/a.ts', b: './x.ts' } } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode !== 'e2e' ? { resolve: { alias: { a: './e2e/app/a.ts' } } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode == 'e2e' ? { resolve: { alias: { a: './e2e/app/a.ts' } } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode !== 'e2e' ? {} : { resolve: { alias: { a: './e2e/app/a.ts' } } });"
		],
		['vite.config.ts', "export default { resolve: { 'alias': { a: './e2e/app/a.ts' } } };"],
		['vite.config.ts', "export default { resolve: { ['alias']: { a: './e2e/app/a.ts' } } };"],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { [name]: { a: './src/a.ts' } } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { alias: aliases } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { alias } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { alias: { ...more } } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { alias: make() } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { 'alias': { a: './src/a.ts' } } } : {});"
		]
	])('flags %s: %s', (file, source) => {
		expect(violations(file, source)).toContain(flagged[0]);
	});

	it.each([
		['src/lib/server/invites/service.ts', 'const r = (tx) => tx.removeMember(a, b);'],
		['src/lib/server/invites/service.spec.ts', 'invites.removeMember(a, b);'],
		['src/lib/server/invites/service.spec.ts', 'invites.removeMemberByEmail(a, b);'],
		['scripts/workshop-bootstrap.ts', "import { bootstrap } from '#lib/server/cli.ts';"],
		['scripts/x.ts', "import { z } from 'zod';"],
		['scripts/x.ts', "import path from 'node:path';"],
		['scripts/ci/db-drift.ts', "import { createDb } from '#lib/server/db/client.ts';"],
		['src/lib/server/forms.ts', 'const data = await request.formData();'],
		['src/lib/ui/Button.svelte', '<script>let { variant, size } = $props();</script>'],
		['vite.config.ts', 'export default { plugins: [] };'],
		['vite.config.ts', 'const a = process.env.X;'],
		['scripts/x.ts', 'const a = process.env.X;'],
		['src/env.ts', 'const a = process.env.X;'],
		['scripts/ci/verify.ts', "import { spawn } from 'node:child_process';"],
		['scripts/ci/verify.ts', "import { audit } from './verify-report.ts';"],
		['scripts/ci/verify.ts', 'const a = process.env.X;'],
		['scripts/ci/criteria.ts', "import { createDb } from '#lib/server/db/client.ts';"],
		['scripts/ci/db-drift.ts', "export { x } from './other.ts';"],
		['src/lib/server/mail/index.ts', "import { capture } from '#lib/server/mail/capture.ts';"],
		['src/lib/server/mail/index.ts', "import { createMailer } from './factory.ts';"],
		[
			'vite.config.ts',
			"export default ({ mode }) => (mode === 'e2e' ? { resolve: { alias: { a: './e2e/app/a.ts' } } } : {});"
		],
		[
			'vite.config.ts',
			"export default ({ mode }) => ({ ...(mode === 'e2e' ? { resolve: { alias: { a: './e2e/app/a.ts' } } } : {}) });"
		]
	])('allows %s: %s', (file, source) => {
		expect(violations(file, source)).toStrictEqual([]);
	});

	it.each([
		['src/lib/server/x.ts', 'console.log(1);'],
		['src/routes/+page.server.ts', 'console.error(1);'],
		['src/lib/server/mail/resend.ts', 'console.log(1);']
	])('flags console in %s', (file, source) => {
		expect(violations(file, source)).toContain(consoleFlagged[0]);
	});

	it.each([
		['src/lib/server/log.ts', 'console.error(1);'],
		['src/lib/server/mail/console.ts', 'console.log(1);'],
		['scripts/workshop-bootstrap.ts', 'console.log(1);']
	])('allows console in %s', (file, source) => {
		expect(violations(file, source)).toStrictEqual([]);
	});
});
