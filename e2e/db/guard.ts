import { e2eDatabaseUrl } from '../env.ts';

const fakeEmail = /^[^@\s]+@example\.test$/i;

export function assertE2eDatabaseUrl(url: string) {
	if (url !== e2eDatabaseUrl) {
		throw new Error('Refusing to touch any database other than the e2e database');
	}
	return url;
}

export function maintenanceUrl(url: string) {
	const parsed = new URL(assertE2eDatabaseUrl(url));
	parsed.pathname = '/postgres';
	return parsed.toString();
}

export function assertFakeEmail(email: string) {
	if (!fakeEmail.test(email)) {
		throw new Error('Refusing to seed an email outside @example.test');
	}
	return email.toLowerCase();
}
