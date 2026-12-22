import type { Linter } from 'eslint';
import playwright from 'eslint-plugin-playwright';
import { processEnv, type Restriction } from './restrictions.ts';
import noCopyConstants from './rules/no-copy-constants.ts';

const specFiles = ['e2e/**/*.spec.ts'];
const insideProve = 'CallExpression[callee.name="prove"] CallExpression';

const expectOnlyInProve: Restriction[] = [
	{
		selector: `CallExpression[callee.name='expect']:not(${insideProve})`,
		message: 'Assert inside prove() so it gets a step and a screenshot.'
	},
	{
		selector: `CallExpression[callee.object.name='expect'][callee.property.name=/^(poll|soft)$/]:not(${insideProve})`,
		message: 'Assert inside prove() so it gets a step and a screenshot.'
	}
];

const fakeEmail = '/@(?!example\\.test(?![a-z0-9.-]))[a-z0-9.-]+\\.[a-z]{2,}/i';

const fakeDataOnly: Restriction[] = [
	{
		selector: `Literal[value=${fakeEmail}]`,
		message: 'Use seeded @example.test addresses only.'
	},
	{
		selector: `TemplateElement[value.cooked=${fakeEmail}]`,
		message: 'Use seeded @example.test addresses only.'
	}
];

const testsObserveStyling: Restriction[] = [
	{
		selector: "CallExpression[callee.property.name='addStyleTag']",
		message: 'Tests observe styling and never change it.'
	},
	{
		selector:
			"CallExpression[callee.property.name='emulateMedia'] Property[key.name='reducedMotion']",
		message: 'Reduced motion is set in the Playwright config, not in journeys.'
	}
];

const pathsOnly: Restriction[] = [
	{
		selector:
			"CallExpression[callee.property.name='goto'] > Literal.arguments:first-child:not([value=/^\\//])",
		message: 'Navigate with a path that starts with /. The origin comes from the runner.'
	},
	{
		selector:
			"CallExpression[callee.property.name='goto'] > TemplateLiteral.arguments:first-child:not([quasis.0.value.cooked=/^\\//])",
		message: 'Navigate with a path that starts with /. The origin comes from the runner.'
	},
	{
		selector:
			'CallExpression:matches([callee.object.name="request"], [callee.object.property.name="request"])[callee.property.name=/^(get|post|put|patch|delete|head|fetch)$/] > Literal.arguments:first-child:not([value=/^\\//])',
		message: 'Request a path that starts with /. The origin comes from the runner.'
	},
	{
		selector:
			"CallExpression[callee.property.name='route'] > Literal.arguments:first-child[value=/^[a-z][a-z0-9+.-]*:/i]",
		message: 'Route by path or glob, not by absolute URL.'
	}
];

const noGoogle: Restriction = {
	selector: 'Literal[value=/accounts\\.google\\.com/]',
	message: 'Only e2e/proof.ts may name Google, to block it.'
};

const valueMatchers = '/^(toBe|toEqual|toStrictEqual|toContain|toMatch)$/';
const copyMessage = 'Assert seeded values, runtime comparisons or short tokens, not copy.';
const cssMessage =
	'Do not assert computed styles or CSS values. Compare computed values at runtime.';

const behaviourNotCopy: Restriction[] = [
	...[
		'Literal.arguments:first-child[value=/\\s/]',
		'Literal.arguments:first-child[regex.pattern=/\\s|\\\\s/]',
		'TemplateLiteral.arguments:first-child > TemplateElement[value.cooked=/\\s/]'
	].map((argument) => ({
		selector: `CallExpression[callee.property.name=${valueMatchers}] > ${argument}`,
		message: copyMessage
	})),
	{
		selector: `CallExpression[callee.property.name=${valueMatchers}]:has(CallExpression[callee.name='getComputedStyle']) > :matches(Literal, TemplateLiteral).arguments:first-child`,
		message: cssMessage
	},
	{
		selector: 'Literal[value=/^-?\\d*\\.?\\d+(px|r?em|%|vh|vw|pt|ch)$/i]',
		message: cssMessage
	},
	{
		selector: 'Literal[value=/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i]',
		message: cssMessage
	},
	{
		selector: "CallExpression[callee.property.name='toHaveCSS']",
		message: 'Assert behaviour and visibility. Screenshots cover how it looks.'
	},
	...[
		'Literal.arguments:first-child[value=/\\s/]',
		'Literal.arguments:first-child[regex.pattern=/\\s|\\\\s/]',
		'TemplateLiteral.arguments:first-child > TemplateElement[value.cooked=/\\s/]'
	].map((argument) => ({
		selector: `CallExpression[callee.property.name=/^(toHaveText|toContainText|toHaveTitle|toHaveAccessibleName)$/] > ${argument}`,
		message: 'Assert seeded values, runtime comparisons or short tokens, not copy.'
	})),
	{
		selector: 'Literal[value=/^rgba?\\(/]',
		message: 'Do not assert colours. Compare computed values at runtime if needed.'
	},
	{
		selector: 'TemplateElement[value.cooked=/^rgba?\\(/]',
		message: 'Do not assert colours. Compare computed values at runtime if needed.'
	}
];

function only(files: string[], restrictions: Restriction[], ignores: string[] = []): Linter.Config {
	return { files, ignores, rules: { 'no-restricted-syntax': ['error', ...restrictions] } };
}

const shared = [...fakeDataOnly, ...testsObserveStyling];

export const e2e: Linter.Config[] = [
	{ ...playwright.configs['flat/recommended'], files: specFiles },
	{
		files: specFiles,
		rules: {
			'playwright/expect-expect': ['error', { assertFunctionNames: ['prove'] }],
			'playwright/no-conditional-in-test': 'error',
			'playwright/no-conditional-expect': 'error',
			'playwright/no-wait-for-timeout': 'error',
			'playwright/no-wait-for-selector': 'error',
			'playwright/no-force-option': 'error',
			'playwright/no-skipped-test': ['error', { allowConditional: false }],
			'playwright/no-focused-test': 'error',
			'playwright/no-raw-locators': 'error',
			'playwright/prefer-web-first-assertions': 'error',
			'playwright/no-networkidle': 'error'
		}
	},
	only(
		['e2e/**/*.ts'],
		[processEnv, ...shared, ...pathsOnly, noGoogle],
		[...specFiles, 'e2e/env.ts', 'e2e/proof.ts']
	),
	only(['e2e/env.ts'], [...shared, ...pathsOnly, noGoogle]),
	only(['e2e/proof.ts'], [processEnv, ...shared]),
	{
		files: specFiles,
		plugins: { e2e: { rules: { 'no-copy-constants': noCopyConstants } } },
		rules: { 'e2e/no-copy-constants': 'error' }
	},
	only(specFiles, [
		processEnv,
		...shared,
		...pathsOnly,
		noGoogle,
		...expectOnlyInProve,
		...behaviourNotCopy
	])
];
