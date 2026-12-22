import { Linter } from 'eslint';
import svelteParser from 'svelte-eslint-parser';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { styling } from '../styling.ts';
import rule from './no-styling-outside-ui.ts';

const linter = new Linter({ configType: 'flat', cwd: '/repo' });
const config: Linter.Config[] = [
	{
		files: ['**/*.ts'],
		languageOptions: { parser: ts.parser, sourceType: 'module' }
	},
	{
		files: ['**/*.svelte'],
		languageOptions: { parser: svelteParser, parserOptions: { parser: ts.parser } }
	},
	{ plugins: { local: { rules: { 'no-styling-outside-ui': rule } } } },
	styling
];

function violations(file: string, source: string) {
	return linter
		.verify(source, config, `/repo/${file}`)
		.map((message) => message.ruleId ?? message.message);
}

const flagged = ['local/no-styling-outside-ui'];
const page = 'src/routes/+page.svelte';
const layout = 'src/routes/+layout.svelte';

describe('no-styling-outside-ui', () => {
	it.each([
		[page, '<p class="x">hi</p>'],
		[page, '<p class={x}>hi</p>'],
		[page, '<p class:on={a}>hi</p>'],
		[page, '<p style="color:red">hi</p>'],
		[page, '<p style:color="red">hi</p>'],
		[page, '<p>hi</p>\n<style>\np { color: red; }\n</style>'],
		[page, '<link rel="stylesheet" href="/x.css" />'],
		[page, '<div {...rest}>x</div>'],
		[page, '<Button class="x">go</Button>'],
		[layout, "<script>import '../app.css';</script>"],
		[layout, "<script>import '@fontsource/ibm-plex-sans';</script>"],
		[layout, "<script>import '@fontsource/ibm-plex-sans/400.css';</script>"],
		[layout, "<script>import s from './a.scss';</script>"],
		[layout, "<script>import s from './a.sass';</script>"],
		[layout, "<script>import s from './a.less';</script>"],
		[layout, "<script>import s from './a.pcss';</script>"],
		[layout, "<script>import s from './a.txt?inline';</script>"],
		['src/lib/server/x.ts', "import s from './a.css?inline';"],
		['src/routes/+page.ts', "import './a.css';"],
		['src/routes/+page.ts', "export * from './a.css';"],
		['src/routes/+page.ts', "export { a } from './a.css';"],
		['src/routes/+page.ts', "el.style.color = 'red';"],
		['src/routes/+page.ts', "el.classList.add('x');"],
		['src/routes/+page.ts', "el.className = 'x';"],
		['src/routes/+page.ts', "el['style'].color = 'red';"],
		[page, '<div CLASS="x">hi</div>'],
		[page, '<svelte:head><style>body { color: red; }</style></svelte:head>'],
		[page, '<svg><style>circle { fill: red; }</style></svg>'],
		[page, '<link rel="preload" as="style" href="/y.css" />'],
		[page, '<link rel="preload" {as} href="/y.css" />'],
		['src/routes/+page.ts', "document.createElement('style');"],
		['src/routes/+page.ts', "document.createElement('LINK');"],
		['src/routes/+page.ts', "document.createElementNS(ns, 'style');"],
		['src/routes/+page.ts', "el.insertAdjacentHTML('beforeend', '<style>a{}</style>');"],
		['src/routes/+page.ts', "el.innerHTML = '<style>a{}</style>';"],
		['src/routes/+page.ts', 'el.outerHTML = `<link rel="stylesheet" href="/x.css">`;'],
		['src/routes/+page.ts', "document.write('<STYLE>a{}</STYLE>');"],
		['src/routes/+page.ts', "Object.assign(el, { className: 'x' });"],
		['src/routes/+page.ts', "Object.assign(el, { style: 'x' });"],
		['src/routes/+page.ts', "Object.assign(el, { ['style']: 'x' });"],
		['src/routes/+page.ts', 'Object.assign(el, { [`className`]: x });'],
		['src/routes/+page.ts', 'el[`style`].color = x;'],
		[page, '<div Style="color:red">hi</div>'],
		[
			page,
			'<script>let rest = $props();</script><svelte:element this={"div"} {...rest}>a</svelte:element>'
		],
		[
			page,
			'<script>let rel = "stylesheet";</script><svelte:head><link {rel} href="/x.css" /></svelte:head>'
		],
		[page, '<link REL={x} href="/x.css" />'],
		[page, '<link {...rest} />'],
		['src/routes/+page.ts', "el.setAttribute('style', 'color:red');"],
		['src/routes/+page.ts', "el.setAttribute('CLASS', 'x');"],
		['src/routes/+page.ts', "el.setAttributeNS('http://x', 'style', 'x');"],
		['src/routes/+page.ts', 'el.setAttribute(name, value);'],
		['src/routes/+page.ts', 'const { style } = el;'],
		['src/routes/+page.ts', 'const { style: s } = el;'],
		['src/routes/+page.ts', 'document.adoptedStyleSheets = [];'],
		['src/routes/+page.ts', "el.attributeStyleMap.set('color', 'red');"],
		['src/routes/+page.ts', 'const sheet = new CSSStyleSheet();'],
		[page, '<script>let a; $effect(() => { a.style.color = "red"; });</script>']
	])('flags %s: %s', (file, source) => {
		expect(violations(file, source)).toContain(flagged[0]);
	});

	it.each([
		[
			'src/lib/ui/Button.svelte',
			'<button class="x">go</button>\n<style>\n.x { color: red; }\n</style>'
		],
		['src/lib/ui/Theme.svelte', "<script>import './tokens.css';</script>"],
		['src/lib/ui/Theme.svelte', "<script>import '@fontsource/ibm-plex-sans/400.css';</script>"],
		['src/lib/ui/Sheet.svelte', '<script>document.body.style.overflow = "hidden";</script>'],
		[
			'src/lib/server/mail/invite-email.ts',
			'const a = `<p style="color:red">x</p>`; el.style.color = \'red\';'
		],
		[page, '<Button variant="primary">go</Button>'],
		[layout, '<svelte:head><link rel="icon" href="/x.svg" /></svelte:head>'],
		[page, '<Button {...rest}>go</Button>'],
		[page, '<link rel="preload" as="image" href="/y.png" />'],
		['src/routes/+page.ts', "el.setAttribute('aria-label', 'x');"],
		['src/routes/+page.ts', "document.createElement('div');"],
		['src/routes/+page.ts', "el.innerHTML = '<p>text</p>';"],
		['src/routes/+page.ts', "Object.assign(target, { title: 'x' });"],
		['src/lib/ui/Sheet.svelte', "<script>el.setAttribute('style', 'x');</script>"],
		[page, '<form method="POST"><Button type="submit">go</Button></form>'],
		['src/routes/+page.ts', "const style = 'x'; export { style };"]
	])('allows %s: %s', (file, source) => {
		expect(violations(file, source)).toStrictEqual([]);
	});
});
