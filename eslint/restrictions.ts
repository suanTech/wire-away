import type { Linter } from 'eslint';

type Restriction = { selector: string; message: string };

const processEnv: Restriction = {
	selector: "MemberExpression[object.name='process'][property.name='env']",
	message: 'Read configuration through src/env.ts instead of process.env.'
};

const handMadeActor: Restriction[] = [
	{
		selector: "TSAsExpression[typeAnnotation.typeName.name='Actor']",
		message: 'Get an Actor from requireActor(locals), not a cast.'
	},
	{
		selector: "TSSatisfiesExpression[typeAnnotation.typeName.name='Actor']",
		message: 'Get an Actor from requireActor(locals), not satisfies.'
	}
];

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
		selector: 'MemberExpression[property.name=/^(invite|membersOf)$/]',
		message: 'Scripts may only bootstrap the first approver. Invite through the People sheet.'
	}
];

const parseForms: Restriction = {
	selector: "CallExpression[callee.property.name='formData']",
	message: 'Read form posts with parseForm(request, schema) so Zod runs first.'
};

const noCsrfOverride: Restriction = {
	selector: 'Property[key.name=/^(csrf|checkOrigin|trustedOrigins)$/]',
	message: "Keep SvelteKit's Origin check on. Do not override csrf."
};

const noStyleProps: Restriction = {
	selector:
		"VariableDeclarator[init.callee.name='$props'] > ObjectPattern > Property[key.name=/^(class|style)$/]",
	message: 'UI components take variants as props, not class or style.'
};

const htmlThroughTag: Restriction[] = [
	{
		selector: 'Literal[value=/<[a-zA-Z/]/]',
		message: 'Write HTML only inside the escaping html tagged template.'
	},
	{
		selector:
			":not(TaggedTemplateExpression[tag.name='html'] > TemplateLiteral) > TemplateElement[value.raw=/<[a-zA-Z/]/]",
		message: 'Write HTML only inside the escaping html tagged template.'
	}
];

function only(files: string[], restrictions: Restriction[], ignores: string[] = []): Linter.Config {
	return { files, ignores, rules: { 'no-restricted-syntax': ['error', ...restrictions] } };
}

export const consoleAllowed: Linter.Config = {
	files: ['scripts/**', 'src/lib/server/log.ts', 'src/lib/server/mail/console.ts'],
	rules: { 'no-console': 'off' }
};

export const restrictions: Linter.Config[] = [
	{
		ignores: ['drizzle.config.ts', 'vite.config.ts', 'scripts/**', 'src/env.ts'],
		rules: { 'no-restricted-syntax': ['error', processEnv, ...handMadeActor] }
	},
	only(['src/lib/server/auth/actor.ts'], [processEnv]),
	only(
		['src/routes/**/*.{ts,js,svelte}', 'src/hooks*.{ts,js}'],
		[processEnv, ...handMadeActor, ...noRemoval, parseForms]
	),
	only(['scripts/*.ts'], [...handMadeActor, ...noRemoval, ...onlyBootstrap]),
	only(['src/lib/ui/**/*.{ts,svelte}'], [processEnv, ...handMadeActor, noStyleProps]),
	only(['src/lib/server/mail/**/*.ts'], [processEnv, ...handMadeActor, ...htmlThroughTag]),
	only(['vite.config.ts', 'svelte.config.{js,ts}'], [noCsrfOverride]),
	consoleAllowed
];
