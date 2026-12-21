import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkshopMembers } from '#lib/members/types.ts';
import Layout from './+layout.svelte';

const state = vi.hoisted(() => {
	const form: unknown = null;
	return { page: { url: new URL('http://localhost:5173/'), form } };
});

vi.mock('$app/state', () => state);

const user = { name: 'Ada Boss', email: 'boss@example.com' };

const approverWorkshop: WorkshopMembers = {
	state: 'ready',
	workshopName: 'Acme Panels',
	role: 'approver',
	members: [
		{ name: 'Ada Boss', email: 'boss@example.com', role: 'approver' },
		{ name: 'Rae Viewer', email: 'rae@example.com', role: 'reviewer' }
	],
	pending: [{ email: 'waiting@example.com', role: 'reviewer', invited: '2026-12-01' }]
};

const reviewerWorkshop: WorkshopMembers = { ...approverWorkshop, role: 'reviewer', pending: [] };

function html(
	path: string,
	workshop: WorkshopMembers | null,
	form: unknown = null,
	signedIn = true
) {
	state.page.url = new URL(path, 'http://localhost:5173');
	state.page.form = form;
	const children = createRawSnippet(() => ({ render: () => '<main>child page</main>' }));
	const data = { user: signedIn ? user : null, workshop };
	return render(Layout, { props: { data, children } as never }).body.replaceAll('&amp;', '&');
}

beforeEach(() => {
	state.page.form = null;
});

describe('root layout', () => {
	it('renders no dialog without a sheet param', () => {
		const body = html('/', null);

		expect(body).not.toContain('<dialog');
		expect(body).toContain('child page');
		expect(body).toContain('href="/?sheet=account"');
	});

	it('ignores an unknown sheet value', () => {
		expect(html('/?sheet=other', approverWorkshop)).not.toContain('<dialog');
	});

	it('renders no top bar or sheet for a signed-out visitor', () => {
		const body = html('/?sheet=members', null, null, false);

		expect(body).not.toContain('<dialog');
		expect(body).not.toContain('sheet=account');
	});

	it('opens the account sheet with a link to Members and a sign-out form', () => {
		const body = html('/?sheet=account', approverWorkshop);

		expect(body).toContain('<dialog open');
		expect(body).toContain('boss@example.com · Approver');
		expect(body).toContain('href="/?sheet=members"');
		expect(body).toContain('Members in this workshop');
		expect(body).toMatch(/<form[^>]*method="POST"[^>]*action="\/\?\/signOut"/);
		expect(body).toContain('href="/"');
	});

	it('renders the Members sheet as an open dialog with the members and a plain close link', () => {
		const body = html('/?sheet=members', reviewerWorkshop);

		expect(body).toMatch(/<dialog open[^>]*aria-labelledby/);
		expect(body).toContain('Rae Viewer');
		expect(body).toContain('rae@example.com');
		expect(body).toMatch(
			/<a[^>]*class="close[^"]*"[^>]*href="\/"|<a[^>]*href="\/"[^>]*class="close/
		);
	});

	it('shows pending invites and the invite form to approvers, posting to the root action', () => {
		const body = html('/?sheet=members', approverWorkshop);

		expect(body).toContain('Waiting to join (1)');
		expect(body).toContain('waiting@example.com');
		expect(body).toMatch(/<form[^>]*method="POST"[^>]*action="\/\?sheet=members&\/invite"/);
		expect(body).toContain('name="email"');
		expect(body).toContain('name="role"');
	});

	it('hides pending invites and the invite form from reviewers', () => {
		const body = html('/?sheet=members', reviewerWorkshop);

		expect(body).not.toContain('Waiting to join');
		expect(body).not.toContain('waiting@example.com');
		expect(body).not.toContain('/invite');
		expect(body).not.toContain('name="email"');
	});

	it('renders a field error inside the dialog', () => {
		const body = html('/?sheet=members', approverWorkshop, {
			errors: { email: 'Enter a valid email address.' },
			values: { role: 'approver' }
		});
		const dialog = body.slice(body.indexOf('<dialog'), body.indexOf('</dialog>'));

		expect(dialog).toContain('Enter a valid email address.');
		expect(dialog).toContain('<option value="approver" selected');
	});

	it('says when the invite was saved but the email did not send', () => {
		const body = html('/?sheet=members', approverWorkshop, {
			email: 'failed',
			created: true,
			address: 'new@example.com',
			values: { email: 'new@example.com', role: 'reviewer' }
		});
		const dialog = body.slice(body.indexOf('<dialog'), body.indexOf('</dialog>'));

		expect(dialog).toContain("Invite saved, but the email didn't send. Submit again to retry.");
		expect(dialog).toContain('value="new@example.com"');
	});

	it('confirms a sent invite and a resent one', () => {
		const sent = html('/?sheet=members', approverWorkshop, {
			email: 'sent',
			created: true,
			address: 'new@example.com'
		});
		const resent = html('/?sheet=members', approverWorkshop, {
			email: 'sent',
			created: false,
			address: 'new@example.com'
		});

		expect(sent).toContain('Invite sent to new@example.com.');
		expect(resent).toContain('new@example.com was already invited. The email was sent again.');
	});

	it('shows a refusal message in the sheet', () => {
		const body = html('/?sheet=members', approverWorkshop, {
			message: 'Only approvers can invite people'
		});

		expect(body).toContain('Only approvers can invite people');
	});

	it('explains when the person is in no workshop or in several', () => {
		expect(html('/?sheet=members', { state: 'none' })).toContain("You're not in a workshop yet.");
		expect(html('/?sheet=members', { state: 'many' })).toContain(
			"You belong to more than one workshop, which isn't supported yet."
		);
	});
});
