export const e2eDatabaseUrl = 'postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_e2e';

export const e2eSecret = 'e2e-only-secret-not-for-production-0000';

export function serverEnv(port: number, path: string) {
	const origin = `http://127.0.0.1:${String(port)}`;
	return {
		HOST: '127.0.0.1',
		PORT: String(port),
		ORIGIN: origin,
		BETTER_AUTH_URL: origin,
		BETTER_AUTH_SECRET: e2eSecret,
		GOOGLE_CLIENT_ID: 'e2e-client-id',
		GOOGLE_CLIENT_SECRET: 'e2e-client-secret',
		DATABASE_URL: e2eDatabaseUrl,
		PATH: path,
		NODE_ENV: 'production'
	};
}

export function mailRecord(line: string) {
	if (!line.startsWith('{')) {
		return undefined;
	}
	try {
		const parsed: unknown = JSON.parse(line);
		const captured =
			typeof parsed === 'object' &&
			parsed !== null &&
			'event' in parsed &&
			parsed.event === 'mail_captured';
		return captured ? line : undefined;
	} catch {
		return undefined;
	}
}

export function runSha(env: { HEAD_SHA?: string }, checkedOut: string) {
	if (env.HEAD_SHA === undefined || env.HEAD_SHA === '') {
		return checkedOut;
	}
	if (!/^[0-9a-f]{40}$/.test(env.HEAD_SHA)) {
		throw new Error('HEAD_SHA must be a 40-character commit sha');
	}
	return env.HEAD_SHA;
}
