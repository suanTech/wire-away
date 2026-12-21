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

function codes(value: string) {
	return Array.from(value).map((char) => char.codePointAt(0) ?? 0);
}

function urlsIn(value: string) {
	const found = value.match(/(?:[a-z][a-z0-9+.-]*:\/\/|www\.(?!\u200d))[^\s"'<>]*/gi) ?? [];
	return [...new Set(found)];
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
		expect(urlsIn(mail.html)).toStrictEqual([signInUrl]);
		expect(urlsIn(mail.text)).toStrictEqual([signInUrl]);
		expect(mail.html).not.toMatch(/token|href="[^"]*[?#]/i);
		expect(mail.text).not.toMatch(/token/i);
	});

	it('makes URL-like names inert so the sign-in URL is the only link', () => {
		const mail = build({
			inviterName: 'Eve http://evil.example/login',
			workshopName: 'Visit www.evil.example or ftp://x.example'
		});

		expect(urlsIn(mail.html)).toStrictEqual([signInUrl]);
		expect(urlsIn(mail.text)).toStrictEqual([signInUrl]);
		expect(urlsIn(mail.subject)).toStrictEqual([]);
		expect(hrefs(mail.html)).toStrictEqual([signInUrl]);
		expect(mail.text).toContain('evil.example/login');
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

		expect(codes(mail.subject).filter((code) => code < 32 || code === 127)).toStrictEqual([]);
		expect(mail.subject).toBe('EveBcc: boss@example.com invited you to W on Wire Away');
	});

	it.each([
		['C1 controls', '\u0080\u0085\u009f'],
		['line and paragraph separators', '\u2028\u2029'],
		['bidi embeddings and overrides', '\u202a\u202b\u202c\u202d\u202e'],
		['bidi isolates', '\u2066\u2067\u2068\u2069'],
		['direction marks', '\u200e\u200f\u061c'],
		['zero-width characters', '\u200b\u200c\u200d'],
		['invisible operators', '\u2060\u2061\u2062\u2063\u2064'],
		['byte order mark and soft hyphen', '\ufeff\u00ad'],
		['tag characters', '\u{e0041}\u{e007f}']
	])('strips %s from names, subject and both parts', (_label, junk) => {
		const mail = build({ inviterName: `A${junk}B`, workshopName: `C${junk}D` });

		expect(mail.subject).toBe('AB invited you to CD on Wire Away');
		expect(mail.text).toContain('AB invited you to CD on Wire Away.');
		expect(mail.html).toContain('<b>AB</b>');
		expect(mail.html).toContain('<b>CD</b>');
	});

	it('caps each name at 80 code points', () => {
		const mail = build({ inviterName: 'i'.repeat(300), workshopName: 'w'.repeat(300) });

		expect(mail.text).toContain(`${'i'.repeat(80)} invited you to ${'w'.repeat(80)} on Wire Away.`);
		expect(mail.text).not.toContain('i'.repeat(81));
		expect(mail.html).toContain(`<b>${'w'.repeat(80)}</b>`);
		expect(mail.html).not.toContain('w'.repeat(81));
	});

	it('caps the subject at 150 code points without splitting a surrogate pair', () => {
		const mail = build({
			inviterName: '\u{1f600}'.repeat(80),
			workshopName: '\u{1f680}'.repeat(80)
		});

		const characters = Array.from(mail.subject);
		expect(characters).toHaveLength(150);
		expect(mail.subject.isWellFormed()).toBe(true);
		expect(characters.at(-1)).toBe('\u{1f680}');
	});

	it('addresses the stored recipient only', () => {
		expect(build({ to: 'only@example.com' }).to).toBe('only@example.com');
	});
});
