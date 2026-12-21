import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';

function html() {
	return render(Page, { props: { data: {}, form: null, params: {} } as never }).body;
}

describe('home page', () => {
	it('wraps its content in the page gutter', () => {
		const body = html();

		expect(body).toMatch(/<main\b[^>]*>[\s\S]*<\/main>/);
		expect(body.indexOf('<main')).toBeLessThan(body.indexOf('Jobs'));
	});

	it('shows the Jobs heading and an empty state', () => {
		const body = html();

		expect(body).toMatch(/<h1\b[^>]*>(?:<!---->)*Jobs(?:<!---->)*<\/h1>/);
		expect(body).toContain('No jobs yet');
		expect(body).not.toContain('Wire Away</h1>');
	});

	it('has no buttons, forms or links that do nothing', () => {
		const body = html();

		expect(body).not.toMatch(/<(button|form|a)\b/);
	});
});
