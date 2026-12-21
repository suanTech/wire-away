import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const uiDir = import.meta.dirname;
const srcDir = path.resolve(uiDir, '../..');

function sourceFiles(dir: string): string[] {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			return sourceFiles(full);
		}
		return /\.(svelte|ts|js|css)$/.test(entry.name) && !/\.spec\.ts$/.test(entry.name)
			? [full]
			: [];
	});
}

function unique(values: Iterable<string>) {
	return [...new Set(values)].sort();
}

describe('design tokens', () => {
	const tokens = fs.readFileSync(path.join(uiDir, 'tokens.css'), 'utf8');
	const defined = new Set([...tokens.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1] ?? ''));
	const components = fs.readdirSync(uiDir).filter((name) => name.endsWith('.svelte'));

	it('has at least the prototype palette', () => {
		expect(unique(defined)).toStrictEqual(
			expect.arrayContaining(['--ink', '--paper', '--amber', '--surface', '--need', '--done'])
		);
	});

	it('defines every custom property the ui components use', () => {
		const used = components.flatMap((name) => {
			const source = fs.readFileSync(path.join(uiDir, name), 'utf8');
			return [...source.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1] ?? '');
		});

		expect(components.length).toBeGreaterThan(10);
		expect(unique(used).filter((name) => !defined.has(name))).toStrictEqual([]);
	});

	it('imports tokens.css exactly once, in Theme.svelte', () => {
		const importers = sourceFiles(srcDir).filter((file) =>
			/import\s+(?:[^'"]+from\s+)?['"][^'"]*tokens\.css['"]/.test(fs.readFileSync(file, 'utf8'))
		);

		expect(importers.map((file) => path.relative(srcDir, file))).toStrictEqual([
			path.join('lib', 'ui', 'Theme.svelte')
		]);
	});

	it('renders Theme from the root layout', () => {
		const layout = fs.readFileSync(path.join(srcDir, 'routes', '+layout.svelte'), 'utf8');

		expect(layout).toMatch(/<Theme\b/);
	});

	describe('page background', () => {
		const theme = fs.readFileSync(path.join(uiDir, 'Theme.svelte'), 'utf8');
		const rule = (selector: string) =>
			theme.match(new RegExp(`:global\\(${selector}\\) \\{([^}]*)\\}`))?.[1] ?? '';

		it('paints the grid on the root so it covers the whole viewport', () => {
			expect(rule('html')).toContain('background-color: var(--paper)');
			expect(rule('html')).toContain('background-attachment: fixed');
			expect(rule('body')).toContain('background: transparent');
		});

		it('has no body margin and keeps the first grid line off the left edge', () => {
			expect(rule('body')).toContain('margin: 0');
			expect(rule('html')).toContain('background-position: -1px -1px');
		});
	});

	it('gives page content the same side gutter as the header', () => {
		const topBar = fs.readFileSync(path.join(uiDir, 'TopBar.svelte'), 'utf8');
		const page = fs.readFileSync(path.join(uiDir, 'Page.svelte'), 'utf8');
		const rowLeft = Number(/padding: 0 \d+px 0 (\d+)px/.exec(topBar)?.[1]);
		const homeLeft = Number(/\.home \{[^}]*padding: 0 (\d+)px/.exec(topBar)?.[1]);
		const gutter = /padding: \d+px (\d+)px/.exec(page)?.[1];

		expect(Number.isFinite(rowLeft + homeLeft)).toBe(true);
		expect(Number(gutter)).toBe(rowLeft + homeLeft);
		expect(page).not.toMatch(/@media/);
	});
});
