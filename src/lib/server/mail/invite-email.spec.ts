import { describe, expect, it } from 'vitest';
import { inviteEmail } from './invite-email.ts';

const signInUrl = 'https://app.example.com/sign-in';

function build(overrides: Partial<Parameters<typeof inviteEmail>[0]> = {}) {
	return inviteEmail({
		to: 'new@example.com',
		inviterName: 'Ada Lovelace',
		workshopName: 'Acme Panels',
		signInUrl,
		...overrides
	});
}

function hrefs(body: string) {
	return [...body.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
}

describe('inviteEmail', () => {
	it('names the inviter and the workshop and says which Google account to use', () => {
		const mail = build();

		expect(mail.subject).toBe('Ada Lovelace invited you to Acme Panels on Wire Away');
		expect(mail.text).toContain('Ada Lovelace invited you to Acme Panels on Wire Away.');
		expect(mail.text).toContain('Sign in with Google using new@example.com');
		expect(mail.html).toContain('Sign in with Google using new@example.com');
	});

	it('links to exactly the sign-in URL, with no query, fragment or token', () => {
		const mail = build();

		expect(hrefs(mail.html)).toStrictEqual([signInUrl]);
		expect(mail.text).toContain(signInUrl);
		expect(mail.html).not.toMatch(/token/i);
		expect(mail.text).not.toMatch(/token/i);
		expect(signInUrl).not.toMatch(/[?#]/);
	});

	it('escapes names in the HTML part and keeps them raw in the text part', () => {
		const mail = build({ inviterName: `<script>&"'`, workshopName: '<b>Eve</b>' });

		expect(mail.html).not.toContain('<script>');
		expect(mail.html).not.toContain('<b>Eve</b>');
		expect(mail.html).toContain('&lt;script&gt;&amp;&quot;&#39;');
		expect(mail.html).toContain('&lt;b&gt;Eve&lt;/b&gt;');
		expect(mail.text).toContain(`<script>&"'`);
		expect(mail.text).toContain('<b>Eve</b>');
	});

	it('always has a text part', () => {
		expect(build().text.length).toBeGreaterThan(0);
	});

	it('strips CR, LF and control characters from the subject', () => {
		const mail = build({
			inviterName: 'Eve\r\nBcc: boss@example.com\u0000\u007f',
			workshopName: 'W'
		});

		const controls = Array.from(mail.subject).filter((char) => {
			const code = char.charCodeAt(0);
			return code < 32 || code === 127;
		});

		expect(controls).toStrictEqual([]);
		expect(mail.subject).toBe('EveBcc: boss@example.com invited you to W on Wire Away');
	});

	it('caps the subject at 150 characters', () => {
		const mail = build({ workshopName: 'x'.repeat(400) });

		expect(mail.subject).toHaveLength(150);
	});

	it('addresses the stored recipient only', () => {
		expect(build({ to: 'only@example.com' }).to).toBe('only@example.com');
	});
});
