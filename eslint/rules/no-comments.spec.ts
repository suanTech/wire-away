import { RuleTester } from 'eslint';
import svelteParser from 'svelte-eslint-parser';
import { describe, expect, it } from 'vitest';
import rule from './no-comments';

const withAssertion = (run: () => unknown) => async () => {
	await run();
	expect(true).toBe(true);
};
RuleTester.describe = describe;
RuleTester.it = (name: string, run: () => unknown) => {
	it(name, withAssertion(run));
};
RuleTester.itOnly = (name: string, run: () => unknown) => {
	it.only(name, withAssertion(run));
};

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: 'module' } });
const svelteTester = new RuleTester({
	languageOptions: { parser: svelteParser, ecmaVersion: 2022, sourceType: 'module' }
});
const one = [{ messageId: 'noComment' as const }];
const two = [...one, ...one];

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
		{ code: '// hello\nconst a = 1;', errors: one },
		{ code: '/* hello */\nconst a = 1;', errors: one },
		{ code: '/** docs */\nconst a = 1;', errors: one },
		{ code: '// @ts-ignore\nconst a = 1;', errors: one },
		{ code: '// @ts-check because\nconst a = 1;', errors: one },
		{ code: 'const a = 1; // trailing', errors: one },
		{ code: '// why: lowercase\nconst a = 1;', errors: one },
		{ code: '// WHY:\nconst a = 1;', errors: one },
		{ code: '// one\n// two\nconst a = 1;', errors: two },
		{ code: '// eslint-disable-next-line local/no-comments\n// hi\nconst a = 1;', errors: 3 },
		{ code: '/* eslint-disable no-console, local/no-comments */\nconst a = 1;', errors: 2 },
		{ code: '// eslint-disable-next-line no-console because\nconsole.log(1);', errors: 2 },
		{ code: '// eslint-env node\nconst a = 1;', errors: one },
		{ code: '// global foo\nconst a = 1;', errors: one },
		{ code: '// exported foo\nconst a = 1;', errors: one },
		{ code: '/** @type {number} */\nconst a = 1;', filename: 'x.ts', errors: one },
		{ code: '/** @type {number} */\nexport default 1;', filename: 'x.js', errors: one },
		{
			code: '/**\n * @type {number}\n * @param {string} x\n */\nexport default 1;',
			filename: 'x.config.js',
			errors: one
		}
	]
});

svelteTester.run('no-comments (svelte)', rule, {
	valid: [
		{ code: '<div>hi</div>', filename: 'a.svelte' },
		{ code: '<!-- WHY: reason -->\n<div>hi</div>', filename: 'a.svelte' },
		{ code: '<!-- svelte-ignore a11y_hidden -->\n<div>hi</div>', filename: 'a.svelte' },
		{ code: '<!-- prettier-ignore -->\n<div>hi</div>', filename: 'a.svelte' },
		{
			code: '<div>hi</div>\n<style>\n/* WHY: reason */\ndiv { color: red; }\n</style>',
			filename: 'a.svelte'
		},
		{ code: '<script>\n// WHY: reason\nlet a = 1;\n</script>', filename: 'a.svelte' }
	],
	invalid: [
		{ code: '<!-- hello -->\n<div>hi</div>', filename: 'a.svelte', errors: one },
		{
			code: '<div>hi</div>\n<style>\n/* hello */\ndiv { color: red; }\n</style>',
			filename: 'a.svelte',
			errors: one
		},
		{ code: '<script>\n// hello\nlet a = 1;\n</script>', filename: 'a.svelte', errors: one },
		{
			code: '<!-- a -->\n<script>\n// b\n</script>\n<style>\n/* c */\n</style>',
			filename: 'a.svelte',
			errors: [...two, ...one]
		}
	]
});
