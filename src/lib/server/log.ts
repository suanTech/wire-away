import type { Log } from './invites/service.ts';

const safeToken = /^[A-Za-z0-9_.-]{1,64}$/;

function token(value: unknown, fallback: string) {
	return typeof value === 'string' && safeToken.test(value) ? value : fallback;
}

function codeOf(error: unknown) {
	let current: unknown = error;
	for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
		const code = (current as Error & { code?: unknown }).code;
		if (typeof code === 'string' && safeToken.test(code)) {
			return code;
		}
		current = current.cause;
	}
	return 'none';
}

function nameOf(error: Error) {
	const className = token(error.constructor.name, 'Error');
	return className === 'Error' ? token(error.name, 'Error') : className;
}

export function describeUnhandled(error: unknown) {
	return {
		event: 'unhandled' as const,
		errorName: error instanceof Error ? nameOf(error) : 'unknown',
		code: codeOf(error)
	};
}

export function authLogger(sink: Log) {
	return (_level: string, _message: string, ...args: unknown[]) => {
		sink(describeUnhandled(args.find((arg) => arg instanceof Error) ?? args[0]));
	};
}

export const log: Log = (entry) => {
	if (entry.event === 'unhandled') {
		console.error(
			JSON.stringify({ event: entry.event, errorName: entry.errorName, code: entry.code })
		);
		return;
	}
	console.error(
		JSON.stringify({
			event: entry.event,
			inviteId: entry.inviteId,
			workshopId: entry.workshopId,
			errorName: entry.errorName
		})
	);
};
