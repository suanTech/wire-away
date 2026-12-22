import { createHmac } from 'node:crypto';

export function signedSessionCookieValue(token: string, secret: string) {
	const signature = createHmac('sha256', secret).update(token).digest('base64');
	return encodeURIComponent(`${token}.${signature}`);
}
