import { DATABASE_URL } from '$app/env/private';
import { createDb } from './client';

const SHUTDOWN_EVENT = 'sveltekit:shutdown';

function onShutdown() {
	void closeDb();
}

let current: ReturnType<typeof createDb> | undefined;

export function getDb() {
	if (!current) {
		if (!DATABASE_URL) {
			throw new Error('DATABASE_URL is not set');
		}
		current = createDb(DATABASE_URL);
		process.once(SHUTDOWN_EVENT, onShutdown);
	}
	return current.db;
}

export async function closeDb() {
	const open = current;
	current = undefined;
	process.off(SHUTDOWN_EVENT, onShutdown);
	await open?.close();
}
