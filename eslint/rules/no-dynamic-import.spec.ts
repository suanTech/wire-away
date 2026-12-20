import { RuleTester } from 'eslint';
import { describe, expect, it } from 'vitest';
import rule from './no-dynamic-import';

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
const bad = (code: string) => ({ code, errors: [{ messageId: 'dynamic' as const }] });

tester.run('no-dynamic-import', rule, {
	valid: [
		{ code: "import { a } from './a.ts';" },
		{ code: "import path from 'node:path';" },
		{ code: 'const resolve = () => 1; resolve();' },
		{ code: 'const url = import.meta.url;' }
	],
	invalid: [
		bad("const m = await import('./store.ts');"),
		bad("const m = require('postgres');"),
		bad("import { createRequire } from 'node:module';"),
		bad("import { createRequire } from 'module';"),
		bad("const url = import.meta.resolve('drizzle-orm');"),
		bad("const fs = process.getBuiltinModule('node:module');"),
		bad('const load = module.createRequire(import.meta.url);'),
		bad("const load = createRequire(import.meta.url)('drizzle-orm');")
	]
});
