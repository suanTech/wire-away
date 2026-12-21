import { html } from './html.ts';
import type { Mail } from './port.ts';

type InviteEmailInput = {
	to: string;
	inviterName?: string;
	workshopName: string;
	signInUrl: string;
};

const maxSubjectLength = 150;
const maxNameLength = 80;
const joiner = '\u200d';

function isControl(code: number) {
	return (
		code <= 0x1f ||
		(code >= 0x7f && code <= 0x9f) ||
		code === 0x061c ||
		code === 0xad ||
		(code >= 0x200b && code <= 0x200f) ||
		(code >= 0x2060 && code <= 0x2064) ||
		code === 0xfeff ||
		(code >= 0xe0000 && code <= 0xe007f) ||
		code === 0x2028 ||
		code === 0x2029 ||
		(code >= 0x202a && code <= 0x202e) ||
		(code >= 0x2066 && code <= 0x2069)
	);
}

function truncate(value: string, length: number) {
	return Array.from(value).slice(0, length).join('');
}

function cleanName(value: string) {
	const stripped = Array.from(value)
		.filter((char) => !isControl(char.codePointAt(0) ?? 0))
		.join('');
	return truncate(stripped.trim(), maxNameLength)
		.replace(/:\/\//g, `:${joiner}//`)
		.replace(/www\./gi, (match) => `${match}${joiner}`);
}

export function inviteEmail(input: InviteEmailInput): Mail {
	const inviter = cleanName(input.inviterName ?? '');
	const workshop = cleanName(input.workshopName) || 'a workshop';
	const lead = inviter ? `${inviter} invited you` : "You've been invited";
	const leadHtml = inviter ? html`<b>${inviter}</b> invited you` : html`You've been invited`;
	const subject = truncate(`${lead} to ${workshop} on Wire Away`, maxSubjectLength);
	const text = [
		`${lead} to ${workshop} on Wire Away.`,
		'',
		`Sign in with Google using ${input.to}:`,
		input.signInUrl,
		''
	].join('\n');
	const body = html`<!doctype html>
		<html>
			<body
				style="margin:0;padding:24px;background:#FBFAF7;color:#1B2C4A;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5"
			>
				<div style="max-width:480px;margin:0 auto">
					<p style="margin:0 0 16px">${leadHtml} to <b>${workshop}</b> on Wire Away.</p>
					<p style="margin:0 0 24px">
						<a
							href="${input.signInUrl}"
							style="display:inline-block;padding:12px 20px;background:#1B2C4A;color:#FBFAF7;text-decoration:none;border-radius:3px;font-weight:600"
							>Sign in to Wire Away</a
						>
					</p>
					<p style="margin:0 0 8px">Sign in with Google using ${input.to}</p>
					<p style="margin:0;color:#566175;font-size:13px">${input.signInUrl}</p>
				</div>
			</body>
		</html>`;
	return { to: input.to, subject, text, html: body.value };
}
