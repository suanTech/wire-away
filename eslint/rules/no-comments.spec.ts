import eslintComments from '@eslint-community/eslint-plugin-eslint-comments';
import { Linter, RuleTester, type ESLint } from 'eslint';
import svelteParser from 'svelte-eslint-parser';
import { describe, expect, it } from 'vitest';
import rule from './no-comments';

RuleTester.describe = describe;
RuleTester.it = (name: string, run: () => unknown) => {
	it(name, async () => {
		await expect(Promise.resolve().then(run)).resolves.toBeUndefined();
	});
};
RuleTester.itOnly = () => {
	throw new Error('only is not allowed in rule tests');
};

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: 'module' } });
const svelteTester = new RuleTester({
	languageOptions: { parser: svelteParser, ecmaVersion: 2022, sourceType: 'module' }
});
const at = (line: number, column: number, endLine = line, endColumn?: number) => [
	{ messageId: 'noComment' as const, line, column, endLine, ...(endColumn ? { endColumn } : {}) }
];
const bare = (line: number) => at(line, 1);
const notFound = (rule: string) => ({
	message: new RegExp(`^Definition for rule '${rule}' was not found\\.$`)
});

tester.run('no-comments', rule, {
	valid: [
		'const a = 1;',
		'// WHY: reason\nconst a = 1;',
		'/* WHY: reason */\nconst a = 1;',
		'/**\n * WHY: reason\n */\nconst a = 1;',
		'// eslint-disable-next-line no-console\nconsole.log(1);',
		'console.log(1); // eslint-disable-line no-console -- reason',
		'/* eslint-disable no-console, no-alert */\nconsole.log(1);',
		'/* eslint-disable */\nconst a = 1;',
		'/* eslint-enable */\nconst a = 1;',
		'/* eslint eqeqeq: "off" */\nconst a = 1;',
		'/* global foo, bar */\nfoo();',
		'/* globals foo */\nfoo();',
		'/* exported foo */\nconst foo = 1;',
		'// @ts-expect-error nope\nconst a = 1;',
		'// @ts-check\nconst a = 1;',
		'// @ts-nocheck\nconst a = 1;',
		'/// <reference types="vite/client" />\nconst a = 1;',
		'// prettier-ignore\nconst a = 1;',
		'// svelte-ignore a11y_missing_attribute\nconst a = 1;',
		'/* v8 ignore next */\nconst a = 1;',
		'/* c8 ignore start */\nconst a = 1;',
		['// @vitest-', 'environment node\nconst a = 1;'].join(''),
		'#!/usr/bin/env node\nconst a = 1;',
		{ code: '/** @type {import("x").Y} */\nexport default {};', filename: 'x.config.js' },
		{ code: '/** @import { Y } from "x" */\nexport default {};', filename: 'x.config.mjs' },
		{ code: '/**\n * @type {import("x").Y}\n */\nexport default {};', filename: 'x.config.cjs' }
	],
	invalid: [
		{ code: '// hello\nconst a = 1;', errors: at(1, 1, 1, 9) },
		{ code: '/* hello */\nconst a = 1;', errors: at(1, 1, 1, 12) },
		{ code: '/** docs */\nconst a = 1;', errors: at(1, 1, 1, 12) },
		{ code: '// @ts-ignore\nconst a = 1;', errors: bare(1) },
		{ code: '// @ts-check because\nconst a = 1;', errors: bare(1) },
		{ code: '// x @ts-expect-error\nconst a = 1;', errors: bare(1) },
		{ code: 'const a = 1; // trailing', errors: at(1, 14, 1, 25) },
		{ code: '// why: lowercase\nconst a = 1;', errors: bare(1) },
		{ code: '// WHY:\nconst a = 1;', errors: bare(1) },
		{ code: '// note WHY: x\nconst a = 1;', errors: bare(1) },
		{
			code: '// one\n// two\nconst a = 1;',
			errors: [...bare(1), ...bare(2)]
		},
		{ code: '// eslint-disable no-console\nconst a = 1;', errors: bare(1) },
		{ code: '// eslint-enable no-console\nconst a = 1;', errors: bare(1) },
		{ code: '// eslint-disable\nconst a = 1;', errors: bare(1) },
		{
			code: '// eslint-disable-next-line local/no-comments\n// hi\nconst a = 1;',
			errors: [notFound('local/no-comments'), ...bare(1), ...bare(2)]
		},
		{
			code: '/* eslint-disable no-console, local/no-comments */\nconst a = 1;',
			errors: [notFound('local/no-comments'), ...bare(1)]
		},
		{
			code: '// eslint-disable-next-line no-console because\nconsole.log(1);',
			errors: [notFound('no-console because'), ...bare(1)]
		},
		{ code: '// eslint-env node\nconst a = 1;', errors: bare(1) },
		{ code: '// global foo\nconst a = 1;', errors: bare(1) },
		{ code: '/* global */\nconst a = 1;', errors: bare(1) },
		{ code: '// exported foo\nconst a = 1;', errors: bare(1) },
		{ code: '/* v8 ignore */\nconst a = 1;', errors: bare(1) },
		{ code: '// prettier-ignore because\nconst a = 1;', errors: bare(1) },
		{ code: '// svelte-ignore\nconst a = 1;', errors: bare(1) },
		{ code: '/*/ <reference types="vite/client" /> */\nconst a = 1;', errors: bare(1) },
		{ code: '/** @type {number} */\nconst a = 1;', filename: 'x.ts', errors: bare(1) },
		{ code: '/** @type {number} */\nexport default 1;', filename: 'x.js', errors: bare(1) },
		{ code: '/** @type {X} */\nexport default 1;', filename: 'x.config.ts', errors: bare(1) },
		{ code: '// @type {X}\nexport default 1;', filename: 'x.config.js', errors: bare(1) },
		{ code: '/** @type {X} prose */\nexport default 1;', filename: 'x.config.js', errors: bare(1) },
		{
			code: '/** @type {X} and {Y} */\nexport default 1;',
			filename: 'x.config.js',
			errors: bare(1)
		},
		{
			code: '/**\n * @type {number}\n * @param {string} x\n */\nexport default 1;',
			filename: 'x.config.js',
			errors: at(1, 1, 4, 4)
		}
	]
});

describe('through the real linter', () => {
	const lint = (code: string) =>
		new Linter().verify(code, {
			plugins: { local: { rules: { 'no-comments': rule } } },
			rules: { 'local/no-comments': 'error' }
		});
	const own = (code: string) =>
		lint(code)
			.filter((m) => m.ruleId === 'local/no-comments')
			.map((m) => [m.line, m.column, m.messageId]);

	it('reports a next-line directive that names this rule', () => {
		expect(own('// eslint-disable-next-line local/no-comments\nconst a = 1;')).toStrictEqual([
			[1, 1, 'noComment']
		]);
	});

	it('reports a directive for another rule that has a reason in the wrong place', () => {
		expect(own('// eslint-disable-next-line no-console because\nconsole.log(1);')).toStrictEqual([
			[1, 1, 'noComment']
		]);
	});

	it('reports eslint-env, which ESLint itself also rejects', () => {
		const messages = lint('/* eslint-env node */\nconst a = 1;');
		expect(messages.some((m) => m.fatal === true)).toBe(true);
		expect(own('/* eslint-env node */\nconst a = 1;')).toStrictEqual([[1, 1, 'noComment']]);
	});

	it('allows a directive for other rules', () => {
		expect(own('// eslint-disable-next-line no-console\nconsole.log(1);')).toStrictEqual([]);
	});
});

svelteTester.run('no-comments (svelte)', rule, {
	valid: [
		{ code: '<div>hi</div>', filename: 'a.svelte' },
		{ code: '<!-- WHY: reason -->\n<div>hi</div>', filename: 'a.svelte' },
		{ code: '<!-- svelte-ignore a11y_hidden -->\n<div>hi</div>', filename: 'a.svelte' },
		{ code: '<!-- prettier-ignore -->\n<div>hi</div>', filename: 'a.svelte' },
		{
			code: '<div>hi</div>\n<style>\n/* prettier-ignore */\ndiv { color: red; }\n</style>',
			filename: 'a.svelte'
		},
		{
			code: '<div>hi</div>\n<style>\n/* WHY: reason */\ndiv { color: red; }\n</style>',
			filename: 'a.svelte'
		},
		{ code: '<script>\n// WHY: reason\nlet a = 1;\n</script>', filename: 'a.svelte' }
	],
	invalid: [
		{
			code: '<!-- hello -->\n<div>hi</div>',
			filename: 'a.svelte',
			errors: at(1, 1, 1, 15)
		},
		{ code: '<!-- svelte-ignore -->\n<div>hi</div>', filename: 'a.svelte', errors: bare(1) },
		{
			code: '<div>hi</div>\n<style>\n/* hello */\ndiv { color: red; }\n</style>',
			filename: 'a.svelte',
			errors: at(3, 1, 3, 12)
		},
		{
			code: '<div>hi</div>\n<style>\n/* WHY: ok */ div { color: red; } /* bad */\n</style>',
			filename: 'a.svelte',
			errors: at(3, 35, 3, 44)
		},
		{
			code: '<script>\n// hello\nlet a = 1;\n</script>',
			filename: 'a.svelte',
			errors: at(2, 1, 2, 9)
		},
		{
			code: '<!-- a -->\n<script>\n// b\n</script>\n<style>\n/* c */\n</style>',
			filename: 'a.svelte',
			errors: [...at(1, 1, 1, 11), ...at(3, 1, 3, 5), ...at(6, 1, 6, 8)]
		}
	]
});

describe('block-form disable of this rule', () => {
	const commentsPlugin = eslintComments as unknown as ESLint.Plugin;
	const lint = (code: string) =>
		new Linter().verify(code, {
			plugins: {
				local: { rules: { 'no-comments': rule } },
				'@eslint-community/eslint-comments': commentsPlugin
			},
			rules: {
				'local/no-comments': 'error',
				'@eslint-community/eslint-comments/no-restricted-disable': ['error', 'local/no-comments']
			}
		});

	it.each([
		['block form', '/* eslint-disable local/no-comments */\nconst a = 1;'],
		['block form with a reason', '/* eslint-disable local/no-comments -- reason */\nconst a = 1;'],
		[
			'block form among other rules',
			'/* eslint-disable no-console, local/no-comments */\nconst a = 1;'
		]
	])('is reported for %s', (_, code) => {
		expect(lint(code).map((m) => m.ruleId)).toContain(
			'@eslint-community/eslint-comments/no-restricted-disable'
		);
	});

	it('does not report a block disable of another rule', () => {
		expect(
			lint('/* eslint-disable no-console */\nconst a = 1;').map((m) => m.ruleId)
		).not.toContain('@eslint-community/eslint-comments/no-restricted-disable');
	});
});
