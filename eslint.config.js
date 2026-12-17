import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import noComments from './eslint/rules/no-comments.ts';

const local = { rules: { 'no-comments': noComments } };

const testFiles = ['**/*.{spec,test}.{js,ts}'];
const dbDriverModules = [
	'drizzle-orm',
	'drizzle-orm/*',
	'postgres',
	'@electric-sql/pglite',
	'@electric-sql/pglite/*'
];
const dbClientModules = [
	'$lib/server/db',
	'$lib/server/db/*',
	'**/server/db',
	'**/server/db/*',
	...dbDriverModules
];

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	{
		ignores: [
			'scripts/*',
			'!scripts/ci/',
			'!scripts/invite.ts',
			'docs/**',
			'prototype/**',
			'tmp/**',
			'drizzle/**'
		]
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
			'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
			'no-restricted-syntax': [
				'error',
				{
					selector: "MemberExpression[object.name='process'][property.name='env']",
					message: 'Read configuration through src/env.ts instead of process.env.'
				}
			]
		}
	},
	{
		files: ['src/**/*.{ts,svelte}', 'eslint/**/*.ts', 'scripts/ci/**/*.ts'],
		ignores: ['src/lib/server/db/**', 'src/lib/server/auth/**', ...testFiles],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: dbClientModules,
							message: 'Only src/lib/server/db/** may import the database client.'
						}
					]
				}
			]
		}
	},
	{
		files: ['src/lib/server/auth/**/*.ts'],
		ignores: testFiles,
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: dbDriverModules,
							message: 'Auth goes through src/lib/server/db/**, not the database driver.'
						}
					]
				}
			]
		}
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
	{
		files: ['drizzle.config.ts', 'scripts/**', 'src/env.ts'],
		rules: { 'no-restricted-syntax': 'off' }
	},
	{
		files: ['scripts/**'],
		rules: { 'no-console': 'off' }
	},
	{
		files: testFiles,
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
		files: ['eslint/rules/*.spec.ts'],
		rules: { 'vitest/valid-title': 'off', 'vitest/valid-describe-callback': 'off' }
	}
);
