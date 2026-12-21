import { describe, expect, it, vi } from 'vitest';
import { handle_action_request as handleActionRequest } from '../../node_modules/@sveltejs/kit/src/runtime/server/page/actions.js';

describe('action routing', () => {
	it('POST /?sheet=members&/invite resolves to the invite action', async () => {
		const invite = vi.fn(() => ({ ok: true }));
		const other = vi.fn(() => ({ ok: false }));
		const request = new Request('http://localhost:5173/?sheet=members&/invite', {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: 'email=a%40b.c&role=reviewer'
		});
		const event = { request, url: new URL(request.url), route: { id: '/' }, setHeaders: vi.fn() };

		const result = await handleActionRequest(event, {}, { actions: { invite, signOut: other } });

		expect(invite).toHaveBeenCalledTimes(1);
		expect(other).not.toHaveBeenCalled();
		expect(result).toMatchObject({ type: 'success', location: '/?sheet=members' });
	});
});
