import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { parseForm } from './forms.ts';

const schema = z.object({
	email: z.string({ error: 'Enter an email.' }).trim().max(254, 'Too long.').pipe(z.email('Bad.')),
	role: z.enum(['reviewer', 'approver'], { error: 'Choose a role.' })
});

function post(fields: Record<string, string>) {
	const body = new URLSearchParams(fields);
	return new Request('http://localhost/', { method: 'POST', body });
}

describe('parseForm', () => {
	it('returns the trimmed, validated data', async () => {
		const result = await parseForm(post({ email: ' a@example.com ', role: 'reviewer' }), schema);

		expect(result).toStrictEqual({ ok: true, data: { email: 'a@example.com', role: 'reviewer' } });
	});

	it('returns field errors and the submitted values', async () => {
		const result = await parseForm(post({ email: 'nope', role: 'admin' }), schema, ['role']);

		expect(result).toStrictEqual({
			ok: false,
			errors: { email: 'Bad.', role: 'Choose a role.' },
			values: { role: 'admin' }
		});
	});

	it('does not echo the email or any other field back unless it is listed', async () => {
		const bad = post({ email: 'secret@nope', role: 'admin', note: 'private' });

		const none = await parseForm(bad, schema);
		const listed = await parseForm(
			post({ email: 'secret@nope', role: 'admin', note: 'private' }),
			schema,
			['role']
		);

		expect(none).toMatchObject({ ok: false, values: {} });
		expect(JSON.stringify([none, listed])).not.toMatch(/secret@nope|private/);
	});

	it('rejects an email over 254 characters', async () => {
		const email = `${'a'.repeat(250)}@example.com`;

		const result = await parseForm(post({ email, role: 'reviewer' }), schema);

		expect(result).toMatchObject({ ok: false, errors: { email: 'Too long.' } });
	});

	it('reports a missing field', async () => {
		const result = await parseForm(post({ role: 'reviewer' }), schema);

		expect(result).toMatchObject({ ok: false, errors: { email: 'Enter an email.' } });
	});
});
