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
	it('shows the prototype copy', () => {
		const body = html(null);

		expect(body).toContain('Sign in to your workshop');
		expect(body).toContain('Use the Google account your invite was sent to.');
		expect(body).toContain(
			'Invite-only. No passwords, and no company data is shown until your invite matches.'
		);
	});

	it('posts Continue with Google from a form', () => {
		const body = html(null);

		expect(body).toMatch(/<form[^>]*method="POST"[^>]*>[\s\S]*<button[^>]*type="submit"/);
		expect(body).toContain('Continue with Google');
		expect(body).not.toContain('href=');
	});

	it('shows no notice without a problem', () => {
		expect(html(null)).not.toContain('role="alert"');
	});

	it('tells a refused sign-in there is no access, without naming an address', () => {
		const body = html('no-access');

		expect(body).toMatch(/role="alert"/);
		expect(body).toContain('No access yet.');
		expect(body).toContain("That Google account isn't invited to a workshop.");
		expect(body).not.toContain(refused);
		expect(body).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
	});

	it('keeps the retry message for other errors', () => {
		const body = html('retry');

		expect(body).toMatch(/role="alert"/);
		expect(body).toContain('Sign-in did not finish. Please try again.');
		expect(body).not.toContain('No access yet.');
	});

	it('drops the prototype-only links', () => {
		const body = html('no-access');

		expect(body).not.toContain('Back to wireaway');
		expect(body).not.toContain('Preview');
	});
});
