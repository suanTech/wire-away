import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import { boundaries } from './eslint/boundaries.ts';
import noComments from './eslint/rules/no-comments.ts';
import importBoundaries from './eslint/rules/import-boundaries.ts';
import noDynamicImport from './eslint/rules/no-dynamic-import.ts';
import mailHtmlTag from './eslint/rules/mail-html-tag.ts';
import noActorCast from './eslint/rules/no-actor-cast.ts';
import noStylingOutsideUi from './eslint/rules/no-styling-outside-ui.ts';
import { e2e } from './eslint/e2e.ts';
import { mailHtml, restrictions } from './eslint/restrictions.ts';
import { styling } from './eslint/styling.ts';

const local = {
	rules: {
		'no-comments': noComments,
		'no-dynamic-import': noDynamicImport,
		'import-boundaries': importBoundaries,
		'mail-html-tag': mailHtmlTag,
		'no-actor-cast': noActorCast,
		'no-styling-outside-ui': noStylingOutsideUi
	}
};

const testFiles = ['**/*.{spec,test}.{js,ts}', '**/*.cases.ts'];
const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	{
		ignores: ['docs/**', 'prototype/**', 'tmp/**', 'drizzle/**']
	},
	js.configs.recommended,
	ts.configs.strictTypeChecked,
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	{
		languageOptions: {
			parserOptions: { projectService: true },
			globals: { ...globals.browser, ...globals.node }
		},
		rules: {
			'no-undef': 'off'
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		}
	},
	{
		files: ['**/*.{js,mjs,cjs,ts,mts,cts,svelte}'],
		plugins: { local },
		rules: { 'local/no-comments': 'error' }
	},
	{
		files: ['src/**/*.{ts,js,svelte}', 'scripts/**/*.{ts,js,mjs,cjs}'],
		ignores: testFiles,
		plugins: { local },
		rules: { 'local/no-dynamic-import': 'error' }
	},
	comments.recommended,
	{
		linterOptions: { reportUnusedDisableDirectives: 'error' },
		rules: {
			'@eslint-community/eslint-comments/no-unlimited-disable': 'error',
			'@eslint-community/eslint-comments/no-unused-disable': 'error',
			'@eslint-community/eslint-comments/require-description': 'error',
			'@eslint-community/eslint-comments/no-restricted-disable': ['error', 'local/no-comments']
		}
	},
	{
		files: ['**/*.{ts,mts,cts,svelte}'],
		rules: {
			'@typescript-eslint/consistent-type-imports': 'error',
			'@typescript-eslint/switch-exhaustiveness-check': 'error',
			'@typescript-eslint/naming-convention': [
				'error',
				{ selector: 'default', format: ['camelCase'], leadingUnderscore: 'allow' },
				{
					selector: 'variable',
					modifiers: ['const', 'global'],
					format: ['camelCase', 'UPPER_CASE']
				},
				{ selector: 'import', format: null },
				{ selector: 'typeLike', format: ['PascalCase'] },
				{ selector: 'enumMember', format: ['PascalCase', 'UPPER_CASE'] },
				{ selector: ['objectLiteralProperty', 'objectLiteralMethod', 'typeProperty'], format: null }
			]
		}
	},
	{
		rules: {
			eqeqeq: 'error',
			curly: ['error', 'all'],
			'no-console': 'error',
			'no-else-return': 'error',
			'object-shorthand': 'error',
			'prefer-template': 'error',
			'no-nested-ternary': 'error',
			'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
			'max-depth': ['error', 3],
			'max-params': ['error', 4],
			complexity: ['error', 12],
			'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }]
		}
	},
	...boundaries,
	{ ...styling, plugins: { local } },
	{
		files: ['scripts/test-extraction.mjs'],
		extends: [ts.configs.disableTypeChecked],
		languageOptions: { parserOptions: { projectService: false } },
		rules: Object.fromEntries(
			[
				'local/no-comments',
				'curly',
				'eqeqeq',
				'no-console',
				'no-else-return',
				'object-shorthand',
				'prefer-template',
				'no-nested-ternary',
				'max-lines-per-function',
				'max-depth',
				'max-params',
				'complexity',
				'max-lines',
				'no-restricted-syntax',
				'preserve-caught-error'
			].map((rule) => [rule, 'off'])
		)
	},
	{
		files: ['**/*.svelte'],
		rules: {
			'svelte/no-at-html-tags': 'error',
			'svelte/require-each-key': 'error',
			'svelte/no-target-blank': 'error',
			'svelte/valid-compile': 'error'
		}
	},
	...restrictions,
	{ ...mailHtml, plugins: { local } },
	{
		files: ['src/**/*.{ts,js,svelte}', 'scripts/**/*.ts'],
		ignores: [...testFiles, 'src/lib/server/auth/actor.ts'],
		plugins: { local },
		rules: { 'local/no-actor-cast': 'error' }
	},
	{
		files: testFiles,
		ignores: ['e2e/**/*.spec.ts'],
		plugins: { vitest },
		rules: {
			...vitest.configs.recommended.rules,
			'vitest/expect-expect': ['error', { assertFunctionNames: ['expect'] }],
			'vitest/no-conditional-expect': 'error',
			'vitest/no-conditional-in-test': 'error',
			'vitest/no-focused-tests': 'error',
			'vitest/no-disabled-tests': 'error',
			'vitest/valid-expect': 'error',
			'vitest/no-identical-title': 'error',
			'vitest/require-to-throw-message': 'error',
			'vitest/prefer-strict-equal': 'error',
			'max-lines-per-function': 'off',
			'max-lines': 'off'
		}
	},
	{
		files: ['src/lib/server/auth/auth.ts'],
		rules: {
			'no-restricted-syntax': [
				'error',
				{
					selector:
						'Property[key.name=/^(allowDifferentEmails|updateUserInfoOnLink|overrideUserInfoOnSignIn)$/]',
					message: 'These options let a sign-in change which user a Google account belongs to.'
				},
				{
					selector: "Property[key.name='trustedProviders'] > ArrayExpression[elements.length>0]",
					message: 'No provider may link to an existing user implicitly.'
				}
			]
		}
	},
	{
		files: ['**/*.spec.ts', '**/*.cases.ts'],
		rules: {
			'no-restricted-syntax': [
				'error',
				{
					selector:
						"CallExpression[callee.property.name='delete']:matches([arguments.0.name='sessions'], [arguments.0.property.name='sessions'])",
					message: 'Revoke sessions through removeMember or revokeSessions, not by deleting rows.'
				}
			]
		}
	},
	{
		files: ['eslint/rules/*.spec.ts'],
		rules: { 'vitest/valid-title': 'off', 'vitest/valid-describe-callback': 'off' }
	},
	...e2e
);
