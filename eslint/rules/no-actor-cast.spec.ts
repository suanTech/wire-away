import { Linter } from 'eslint';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript-eslint';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import rule from './no-actor-cast.ts';

const actorSource = `declare const actorBrand: unique symbol;
export type Actor = { readonly userId: string; readonly [actorBrand]: true };
export type Alias = Actor;
export type Wrapped = Actor | null;
`;

describe('no-actor-cast', () => {
	let dir = '';
	let linter = new Linter({ configType: 'flat' });

	beforeAll(() => {
		dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wa-actor-')));
		linter = new Linter({ configType: 'flat', cwd: dir });
		fs.writeFileSync(path.join(dir, 'actor.ts'), actorSource);
		fs.writeFileSync(
			path.join(dir, 'tsconfig.json'),
			JSON.stringify({ compilerOptions: { strict: true, module: 'esnext', target: 'es2022' } })
		);
	});

	afterAll(() => {
		fs.rmSync(dir, { recursive: true, force: true });
	});

	function violations(name: string, body: string) {
		const file = path.join(dir, name);
		const source = `import type * as ns from './actor.ts';\nimport type { Actor, Alias, Wrapped } from './actor.ts';\ndeclare function make<T>(): T;\ndeclare const id: string;\nexport const keep = [ns, id] as unknown[];\n${body}\n`;
		fs.writeFileSync(file, source);
		return linter
			.verify(
				source,
				[
					{
						files: ['**/*.ts'],
						languageOptions: {
							parser: ts.parser,
							parserOptions: { projectService: true, tsconfigRootDir: dir }
						},
						plugins: { local: { rules: { 'no-actor-cast': rule } } },
						rules: { 'local/no-actor-cast': 'error' }
					}
				],
				file
			)
			.map((message) => message.ruleId ?? message.message);
	}

	it.each([
		['as', 'export const a = { userId: id } as Actor;'],
		['satisfies', 'export const a = { userId: id } satisfies Actor;'],
		['angle brackets', 'export const a = <Actor>{ userId: id };'],
		['an alias', 'export const a = { userId: id } as Alias;'],
		['a qualified name', 'export const a = { userId: id } as ns.Actor;'],
		['a local alias', 'type Mine = Actor;\nexport const a = { userId: id } as Mine;'],
		['a union', 'export const a = { userId: id } as Wrapped;'],
		['an intersection', 'export const a = { userId: id } as Actor & { extra: 1 };'],
		['an explicit generic argument', 'export const a = make<Actor>();'],
		['an aliased generic argument', 'export const a = make<ns.Alias>();'],
		['a constructor generic', 'export const a = new Array<Actor>();']
	])('flags %s', (_label, body) => {
		expect(violations('flagged.ts', body)).toContain('local/no-actor-cast');
	});

	it.each([
		['a plain object type', 'export const a = { userId: id } as { userId: string };'],
		['an unrelated generic', 'export const a = make<string>();'],
		['unknown', 'export const a = { userId: id } as unknown;'],
		['an inferred value', 'export const a: Actor | undefined = undefined;']
	])('allows %s', (_label, body) => {
		expect(violations('allowed.ts', body)).toStrictEqual([]);
	});
});
