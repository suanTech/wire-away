import type { Linter } from 'eslint';

type Restriction = { selector: string; message: string };

const processEnv: Restriction = {
	selector: "MemberExpression[object.name='process'][property.name='env']",
	message: 'Read configuration through src/env.ts instead of process.env.'
};

const noRemoval: Restriction[] = [
	{
		selector: 'MemberExpression[property.name=/^removeMember(ByEmail)?$/]',
		message: 'Nothing in v1 removes members. removeMember has no callers outside the service.'
	},
	{
		selector: 'Property[key.name=/^removeMember(ByEmail)?$/]',
		message: 'Nothing in v1 removes members. removeMember has no callers outside the service.'
	}
];

const onlyBootstrap: Restriction[] = [
	{
		selector: 'ImportDeclaration[source.value!=/^(zod|node:[a-z/]+|#lib\\/server\\/cli\\.ts)$/]',
		message: 'Scripts may only import #lib/server/cli.ts, which exposes bootstrap and nothing else.'
	},
	{
		selector: 'ExportNamedDeclaration[source], ExportAllDeclaration',
		message: 'Scripts may not re-export from other modules.'
	},
	{
		selector: 'MemberExpression[computed=true]',
		message: 'Scripts may not use computed member access.'
	},
	{
		selector:
			'MemberExpression[property.name=/^(invite|membersOf)$/], Property[key.name=/^(invite|membersOf)$/]',
		message: 'Scripts may only bootstrap the first approver. Invite through the Members sheet.'
	}
];

const parseForms: Restriction = {
	selector: "CallExpression[callee.property.name='formData']",
	message: 'Read form posts with parseForm(request, schema) so Zod runs first.'
};

const csrfNames = '/^(csrf|checkOrigin|trustedOrigins)$/';

const noCsrfOverride: Restriction[] = [
	`Property[key.name=${csrfNames}]`,
	`Property[key.value=${csrfNames}]`,
	'Property[computed=true]',
	`MemberExpression[property.name=${csrfNames}]`,
	`MemberExpression[property.value=${csrfNames}]`
].map((selector) => ({
	selector,
	message: "Keep SvelteKit's Origin check on. Do not override csrf."
}));

const noStyleProps: Restriction = {
	selector:
		"VariableDeclarator[init.callee.name='$props'] > ObjectPattern > Property[key.name=/^(class|style)$/]",
	message: 'UI components take variants as props, not class or style.'
};

function only(files: string[], restrictions: Restriction[], ignores: string[] = []): Linter.Config {
	return { files, ignores, rules: { 'no-restricted-syntax': ['error', ...restrictions] } };
}

const consoleAllowed: Linter.Config = {
	files: ['scripts/**', 'src/lib/server/log.ts', 'src/lib/server/mail/console.ts'],
	rules: { 'no-console': 'off' }
};

export const mailHtml: Linter.Config = {
	files: ['src/lib/server/mail/**/*.ts'],
	ignores: ['**/*.{spec,test}.{js,ts}'],
	rules: { 'local/mail-html-tag': 'error' }
};

export const restrictions: Linter.Config[] = [
	{
		ignores: ['drizzle.config.ts', 'vite.config.ts', 'scripts/**', 'src/env.ts'],
		rules: { 'no-restricted-syntax': ['error', processEnv] }
	},
	only(['src/lib/server/auth/actor.ts'], [processEnv]),
	only(
		['src/routes/**/*.{ts,js,svelte}', 'src/hooks*.{ts,js}'],
		[processEnv, ...noRemoval, parseForms]
	),
	only(
		['scripts/**/*.{ts,mjs,js}'],
		[...noRemoval, ...onlyBootstrap],
		['scripts/ci/**', 'scripts/test-extraction.mjs']
	),
	only(['src/lib/ui/**/*.{ts,svelte}'], [processEnv, noStyleProps]),
	only(['src/lib/server/mail/**/*.ts'], [processEnv]),
	only(['vite.config.ts', 'svelte.config.{js,ts}'], noCsrfOverride),
	consoleAllowed
];
