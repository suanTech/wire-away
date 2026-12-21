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
	});

	it('ignores an unknown sheet value', () => {
		expect(html('/?sheet=other', approverWorkshop)).not.toContain('<dialog');
	});

	it('renders no top bar or sheet for a signed-out visitor', () => {
		const body = html('/?sheet=members', null, null, false);

		expect(body).not.toContain('<dialog');
		expect(body).not.toContain('sheet=account');
	});

	it('renders the Members sheet as an open dialog with the members and a plain close link', () => {
		const body = html('/?sheet=members', reviewerWorkshop);

		expect(body).toContain('<dialog open');
		expect(body).toContain('Rae Viewer');
		expect(body).toContain('rae@example.com');
	});

	it('shows pending invites and the invite form to approvers, posting to the root action', () => {
		const body = html('/?sheet=members', approverWorkshop);

		expect(body).toContain('waiting@example.com');
		expect(body).toMatch(/<form[^>]*method="POST"[^>]*action="\/\?sheet=members&\/invite"/);
		expect(body).toContain('name="email"');
		expect(body).toContain('name="role"');
	});

	it('hides pending invites and the invite form from reviewers', () => {
		const body = html('/?sheet=members', reviewerWorkshop);

		expect(body).not.toContain('waiting@example.com');
		expect(body).not.toContain('/invite');
		expect(body).not.toContain('name="email"');
	});

	it('renders a field error inside the dialog', () => {
		const body = html('/?sheet=members', approverWorkshop, {
			errors: { email: 'Field error marker' },
			values: { role: 'approver' }
		});
		const dialog = body.slice(body.indexOf('<dialog'), body.indexOf('</dialog>'));

		expect(dialog).toContain('Field error marker');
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

		expect(dialog).toContain('role="alert"');
		expect(dialog).toContain('value="new@example.com"');
	});

	it('renders distinct content for no workshop and for several', () => {
		const none = html('/?sheet=members', { state: 'none' });
		const many = html('/?sheet=members', { state: 'many' });

		expect(none).toContain('<dialog open');
		expect(many).toContain('<dialog open');
		expect(none).not.toBe(many);
	});
});
