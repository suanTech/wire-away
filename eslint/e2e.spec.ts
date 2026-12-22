import { ESLint, Linter } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { e2e } from './e2e.ts';
import { restrictions } from './restrictions.ts';

const linter = new Linter({ configType: 'flat', cwd: '/repo' });
const config: Linter.Config[] = [
	{
		files: ['**/*.ts'],
		languageOptions: { parser: ts.parser, sourceType: 'module' }
	},
	{ rules: { 'no-console': 'error' } },
	...restrictions,
	...e2e
];

function violations(file: string, source: string) {
	return linter
		.verify(source, config, `/repo/${file}`)
		.map((message) => message.ruleId ?? message.message);
}

function inTest(body: string) {
	return `test('journey', async ({ page }) => { ${body} });`;
}

function proved(body: string) {
	return inTest(`await prove('step', async () => { ${body} });`);
}

const after = (declaration: string, body: string) => `${declaration}\n\n${proved(body)}`;

const spec = 'e2e/members.spec.ts';
const restricted = ['no-restricted-syntax'];

describe('e2e spec rules', () => {
	it.each([
		['expect outside prove', inTest("await expect(page).toHaveURL('/');")],
		['expect.poll outside prove', inTest('await expect.poll(() => 1).toBe(1);')],
		['expect.soft outside prove', inTest('await expect.soft(page).toHaveURL(x);')],
		['expect after prove', `${proved('await page.goto("/");')}\nexpect(1).toBe(1);`],
		['foreign email', proved("await page.getByLabel('Email').fill('a@gmail.com');")],
		[
			'foreign email template',
			proved('await page.getByLabel(`Email`).fill(`a@gmail.com${suffix}`);')
		],
		['foreign email with trailing text', proved("log('a@example.test.evil.com');")],
		['absolute goto', proved("await page.goto('http://127.0.0.1:3000/x');")],
		['relative goto', proved("await page.goto('x');")],
		['template goto', proved('await page.goto(`${origin}/x`);')],
		['absolute request', proved("await page.request.post('https://x.example.test/y', { form });")],
		['bare request', proved("await request.get('y');")],
		['absolute route', proved("await context.route('https://a.example.test/**', handler);")],
		['google literal', proved("const target = 'accounts.google.com';")],
		['toHaveCSS', proved("await expect(page.getByRole('heading')).toHaveCSS('color', c);")],
		[
			'toHaveText sentence',
			proved("await expect(page.getByRole('heading')).toHaveText('Sign in now');")
		],
		[
			'not toHaveText sentence',
			proved("await expect(page.getByRole('heading')).not.toHaveText('Sign in now');")
		],
		[
			'toContainText sentence',
			proved("await expect(page.getByRole('alert')).toContainText('No access');")
		],
		[
			'toContainText template',
			proved('await expect(page.getByRole("alert")).toContainText(`No ${x} access`);')
		],
		['toHaveTitle sentence', proved("await expect(page).toHaveTitle('Sign in');")],
		[
			'toHaveAccessibleName sentence',
			proved("await expect(loc).toHaveAccessibleName('Open menu');")
		],
		['toHaveText regex sentence', proved('await expect(loc).toHaveText(/^Sign in/);')],
		['rgb literal', proved("const colour = 'rgb(0, 0, 0)';")],
		['rgba literal', proved("const colour = 'rgba(0,0,0,.5)';")],
		['process env', proved('const a = process.env.X;')],
		['addStyleTag', proved("await page.addStyleTag({ content: 'x' });")],
		['reduced motion', proved("await page.emulateMedia({ reducedMotion: 'reduce' });")],
		[
			'innerText sentence with toContain',
			proved(
				"expect(await page.evaluate(() => document.body.innerText)).toContain('Sign in to continue');"
			)
		],
		[
			'textContent sentence with toBe',
			proved("expect(await page.evaluate(() => document.body.textContent)).toBe('Sign in now');")
		],
		[
			'innerText held in a variable then toContain',
			proved(
				"const text = await page.evaluate(() => document.body.innerText); expect(text).toContain('No access here');"
			)
		],
		['toMatch regex sentence', proved('expect(text).toMatch(/No access/);')],
		['toMatch string sentence', proved("expect(text).toMatch('No access');")],
		['toEqual sentence', proved("expect(text).toEqual('No access');")],
		['toStrictEqual sentence', proved("expect(text).toStrictEqual('No access');")],
		['toBe template sentence', proved('expect(text).toBe(`No access`);')],
		['not toContain sentence', proved("expect(text).not.toContain('No access');")],
		[
			'computed font size with toBe',
			proved(
				"expect(await page.evaluate(() => getComputedStyle(document.body).fontSize)).toBe('16px');"
			)
		],
		[
			'computed numeric size with toBe',
			proved(
				'expect(await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize))).toBe(16);'
			)
		],
		[
			'computed value with toEqual',
			proved("expect(await page.evaluate(() => getComputedStyle(el).display)).toEqual('flex');")
		],
		['pixel literal', proved("expect(size).toBe('16px');")],
		['rem literal', proved("expect(size).toBe('1.5rem');")],
		['hex colour', proved("expect(colour).toBe('#ff00aa');")]
	])('flags %s', (_name, source) => {
		expect(violations(spec, source)).toContain(restricted[0]);
	});

	it.each([
		[
			'const sentence to toHaveText',
			after(
				"const sentence = 'No access here';",
				"await expect(page.getByRole('alert')).toHaveText(sentence);"
			)
		],
		[
			'const sentence to toContainText',
			after(
				"const sentence = 'No access here';",
				"await expect(page.getByRole('alert')).toContainText(sentence);"
			)
		],
		[
			'const sentence to toContain',
			after("const sentence = 'No access here';", 'expect(text).toContain(sentence);')
		],
		[
			'const regex sentence',
			after('const pattern = /No access/;', 'await expect(loc).toHaveText(pattern);')
		],
		[
			'const template sentence',
			after('const sentence = `No access here`;', 'await expect(loc).toHaveTitle(sentence);')
		],
		[
			'const sentence in the test body',
			"test('journey', async ({ page }) => { const sentence = 'No access here'; await prove('step', async () => { await expect(loc).toHaveText(sentence); }); });"
		]
	])('flags %s', (_name, source) => {
		expect(violations(spec, source)).toContain('e2e/no-copy-constants');
	});

	it.each([
		['skipped test', "test.skip('x', async () => {});"],
		['focused test', "test.only('x', async () => {});"],
		['fixme test', "test.fixme('x', async () => {});"],
		['timeout wait', proved('await page.waitForTimeout(100);')],
		['selector wait', proved("await page.waitForSelector('x');")],
		['forced click', proved("await page.getByRole('button').click({ force: true });")],
		['networkidle', proved("await page.goto('/', { waitUntil: 'networkidle' });")],
		['raw locator', proved("await expect(page.locator('.x')).toBeVisible();")],
		[
			'conditional in test',
			inTest("if (x) { await prove('a', async () => { await expect(page).toHaveURL('/'); }); }")
		],
		['test without prove', inTest("await page.goto('/');")],
		[
			'non web-first assertion',
			proved("expect(await page.getByRole('button').isVisible()).toBe(true);")
		]
	])('flags %s', (_name, source) => {
		expect(violations(spec, source).some((id) => id.startsWith('playwright/'))).toBe(true);
	});

	it.each([
		[
			'seeded assertions',
			proved("await expect(page.getByRole('heading')).toHaveText(seeded.name);")
		],
		['token assertion', proved("await expect(page.getByRole('alert')).not.toContainText('@');")],
		[
			'role and name locator',
			proved("await page.getByRole('button', { name: 'Send invite' }).click();")
		],
		['seeded email template', proved('const mail = `${id}@example.test`;')],
		['seeded email literal', proved("const mail = 'ada@example.test';")],
		['relative goto', proved("await page.goto('/?sheet=members');")],
		['relative request', proved("await page.request.post('/?sheet=members&/invite', { form });")],
		['colour scheme', proved("await page.emulateMedia({ colorScheme: 'dark' });")],
		[
			'computed colours',
			proved(
				'const bg = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);'
			)
		],
		[
			'anchored regex name',
			proved("await page.getByRole('link', { name: /^Members in this workshop/ }).click();")
		],
		['regex without whitespace', proved('await expect(loc).toHaveText(/^\\d+$/);')],
		[
			'computed values compared at runtime',
			proved(
				'expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(light);'
			)
		],
		[
			'computed values compared with an awaited value',
			proved(
				'expect(await a(page)).toBe(await page.evaluate(() => getComputedStyle(document.body).fontSize));'
			)
		],
		[
			'font families joined and matched by token',
			proved("expect(families.join(' ')).toContain('IBM');")
		],
		['status code', proved('expect(response.status()).toBe(403);')],
		['text equal to a seeded value', proved('expect(text).toContain(seeded.name);')],
		[
			'const bound to a single token',
			after("const token = 'Approver';", 'expect(text).toContain(token);')
		],
		[
			'const bound to a seeded value',
			after('const name = seeded.name;', 'expect(text).toContain(name);')
		],
		['runtime text comparison', proved('expect(await alertText()).not.toBe(refusal);')]
	])('allows %s', (_name, source) => {
		expect(violations(spec, source)).toStrictEqual([]);
	});
});

describe('e2e support file rules', () => {
	it.each([
		['e2e/fixtures.ts', "const a = 'x@gmail.com';"],
		['e2e/db/seed.ts', "const a = 'x@gmail.com';"],
		['e2e/fixtures.ts', 'const a = process.env.X;'],
		['e2e/db/reset.ts', 'const a = process.env.X;'],
		['e2e/fixtures.ts', "const a = 'accounts.google.com';"],
		['e2e/fixtures.ts', "await page.goto('https://x.example.test/');"],
		['e2e/fixtures.ts', "await context.route('https://accounts.google.com/**', h);"],
		['e2e/env.ts', "const a = 'x@gmail.com';"],
		['e2e/env.ts', "await context.route('https://a.example.test/**', h);"],
		['e2e/proof.ts', "const a = 'x@gmail.com';"],
		['e2e/proof.ts', 'const a = process.env.X;'],
		['e2e/fixtures.ts', "await page.addStyleTag({ content: 'x' });"]
	])('flags %s: %s', (file, source) => {
		const found = violations(file, source);
		expect(found).toContain(restricted[0]);
	});

	it.each([
		['e2e/env.ts', 'const a = process.env.X;'],
		['e2e/proof.ts', "await context.route('https://accounts.google.com/**', (r) => r.abort());"],
		['e2e/proof.ts', "const google = 'accounts.google.com';"],
		['e2e/fixtures.ts', "const a = 'x@example.test';"],
		['e2e/db/seed.ts', 'const a = `${id}@example.test`;'],
		['e2e/db/seed.ts', 'const pattern = /@example\\.test$/;'],
		['e2e/env.ts', "const url = 'postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_e2e';"],
		['e2e/fixtures.ts', "import { test } from '@playwright/test';"],
		['e2e/fixtures.ts', 'test.skip(x);'],
		['e2e/db/guard.test.ts', "it.skip('x', () => {});"]
	])('allows %s: %s', (file, source) => {
		expect(violations(file, source)).toStrictEqual([]);
	});
});

describe('e2e config resolution', () => {
	const eslint = new ESLint({ cwd: process.cwd() });

	async function rules(file: string) {
		const resolved = await eslint.calculateConfigForFile(file);
		const all = resolved?.rules ?? {};
		return Object.fromEntries(
			Object.entries(all).filter(([, setting]) => {
				const level = Array.isArray(setting) ? setting[0] : setting;
				return !['0', 'off'].includes(String(level));
			})
		);
	}

	it('keeps vitest rules off e2e specs and holds them to the repo limits', async () => {
		const found = await rules('e2e/members.spec.ts');
		expect(Object.keys(found).filter((name) => name.startsWith('vitest/'))).toStrictEqual([]);
		expect(found['max-lines-per-function']).toStrictEqual([
			2,
			{ max: 60, skipBlankLines: true, skipComments: true }
		]);
		expect(found['playwright/expect-expect']).toBeDefined();
		expect(found['local/no-comments']).toBeDefined();
	});

	it('keeps vitest rules on e2e unit tests', async () => {
		const found = await rules('e2e/db/guard.test.ts');
		expect(found['vitest/valid-expect']).toBeDefined();
		expect(Object.keys(found).filter((name) => name.startsWith('playwright/'))).toStrictEqual([]);
	});

	it('applies the styling ban to e2e files', async () => {
		expect((await rules('e2e/proof.ts'))['local/no-styling-outside-ui']).toBeDefined();
	});

	it('lints playwright.config.ts and e2e files with type information', async () => {
		const resolved = await eslint.calculateConfigForFile('e2e/fixtures.ts');
		expect(resolved?.languageOptions.parserOptions).toMatchObject({ projectService: true });
	});
});
