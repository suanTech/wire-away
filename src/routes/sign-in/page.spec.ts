import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';
import type { PageProps } from './$types';

type Problem = 'no-access' | 'retry' | null;

const refused = 'refused.person@example.com';

function html(problem: Problem) {
	const data = {
		user: null,
		problem,
		email: refused,
		address: refused
	} as unknown as PageProps['data'];
	return render(Page, { props: { data, form: { email: refused }, params: {} } as never }).body;
}

describe('sign-in page', () => {
	it('posts Continue with Google from a form', () => {
		const body = html(null);

		expect(body).toMatch(/<form[^>]*method="POST"[^>]*>[\s\S]*<button[^>]*type="submit"/);
		expect(body).not.toContain('href=');
	});

	it('shows no notice without a problem', () => {
		expect(html(null)).not.toContain('role="alert"');
	});

	it('tells a refused sign-in there is no access, without naming an address', () => {
		const body = html('no-access');

		expect(body).toMatch(/role="alert"/);
		expect(body).not.toContain(refused);
		expect(body).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
	});

	it('shows a different notice for other errors', () => {
		const body = html('retry');

		expect(body).toMatch(/role="alert"/);
		expect(body).not.toBe(html('no-access'));
	});
});
