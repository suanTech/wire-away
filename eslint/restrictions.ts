import type { Linter } from 'eslint';

export type Restriction = { selector: string; message: string };

export const processEnv: Restriction = {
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

const e2eMode =
	"ConditionalExpression[test.operator='==='][test.left.name='mode'][test.right.value='e2e']";
const aliasProperty = ":matches(Property[key.name='alias'], Property[key.value='alias'])";

const aliasOnlyInE2e: Restriction[] = [
	{
		selector: `${aliasProperty}:not(${e2eMode} > ObjectExpression.consequent ${aliasProperty})`,
		message: "resolve.alias may only appear in the mode === 'e2e' branch."
	},
	{
		selector: `${aliasProperty} > :not(ObjectExpression).value`,
		message: 'Write aliases as an object literal so each target can be checked.'
	},
	{
		selector: `${aliasProperty} > ObjectExpression > :not(Property)`,
		message: 'Alias entries must be plain properties, not spreads.'
	},
	{
		selector: `${aliasProperty} > ObjectExpression > Property:not([value.type='Literal'][value.value=/^\\.\\/e2e\\/app\\//])`,
		message: 'Alias targets must be string literals under ./e2e/app/.'
	}
];

const onlyNodeAndSiblings: Restriction = {
	selector: 'ImportDeclaration[source.value!=/^(node:[a-z/_]+|\\.\\/[a-z-]+\\.ts)$/]',
	message: 'The e2e runner may import only node: modules and its sibling scripts/ci files.'
};

const captureViaAlias: Restriction = {
	selector: 'ImportDeclaration[source.value=/^\\..*\\/capture(\\.[jt]s)?$/]',
	message: 'Import capture as #lib/server/mail/capture.ts so the e2e build can alias it.'
};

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
		ignores: ['drizzle.config.ts', 'vite.config.ts', 'scripts/**', 'src/env.ts', 'e2e/env.ts'],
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
	only(['src/lib/server/mail/index.ts'], [processEnv, captureViaAlias]),
	only(['svelte.config.{js,ts}'], noCsrfOverride),
	only(['vite.config.ts'], [...noCsrfOverride, ...aliasOnlyInE2e]),
	only(['scripts/ci/verify.ts'], [onlyNodeAndSiblings]),
	consoleAllowed
];
