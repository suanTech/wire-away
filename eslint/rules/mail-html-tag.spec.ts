import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { mailHtml } from '../restrictions.ts';
import rule from './mail-html-tag.ts';

const linter = new Linter({ configType: 'flat', cwd: '/repo' });
const config: Linter.Config[] = [
	{ files: ['**/*.ts'], languageOptions: { parser: ts.parser, sourceType: 'module' } },
	{ plugins: { local: { rules: { 'mail-html-tag': rule } } } },
	mailHtml
];

function violations(file: string, source: string) {
	return linter
		.verify(source, config, `/repo/${file}`)
		.map((message) => message.ruleId ?? message.message);
}

const file = 'src/lib/server/mail/x.ts';
const flagged = ['local/mail-html-tag'];

describe('mail-html-tag', () => {
	it.each([
		['an untagged template', 'const a = `<p>${name}</p>`;'],
		['a plain string', "const a = '<p>x</p>';"],
		['another tag', 'const a = other`<p>${name}</p>`;'],
		[
			'a local function named html',
			'const html = (s: TemplateStringsArray) => s.join("");\nconst a = html`<p>${name}</p>`;'
		],
		[
			'html imported from another module',
			"import { html } from './other.ts';\nconst a = html`<p>${name}</p>`;"
		],
		[
			'a different export under the name html',
			"import { escapeHtml as html } from './html.ts';\nconst a = html`<p>${name}</p>`;"
		],
		[
			'a shadowed html',
			"import { html } from './html.ts';\nfunction f(html: (s: TemplateStringsArray) => string) { return html`<p>x</p>`; }"
		],
		[
			'an expression inside the tagged template',
			"import { html } from './html.ts';\nconst a = html`<p>${`<b>${x}</b>`}</p>`;"
		]
	])('flags %s', (_label, source) => {
		expect(violations(file, source)).toContain(flagged[0]);
	});

	it.each([
		['the imported tag', "import { html } from './html.ts';\nconst a = html`<p>${name}</p>`;"],
		['an aliased import', "import { html as h } from './html.ts';\nconst a = h`<p>${name}</p>`;"],
		[
			'an alias-path import',
			"import { html } from '#lib/server/mail/html.ts';\nconst a = html`<p>${name}</p>`;"
		],
		['text with no markup', "const a = `plain ${name} text`; const b = 'a < b';"]
	])('allows %s', (_label, source) => {
		expect(violations(file, source)).toStrictEqual([]);
	});

	it('only applies to the mail directory and not to its specs', () => {
		expect(violations('src/lib/server/other.ts', "const a = '<p>x</p>';")).toStrictEqual([]);
		expect(violations('src/lib/server/mail/x.spec.ts', "const a = '<p>x</p>';")).toStrictEqual([]);
	});
});
