import { DATABASE_URL } from '$app/env/private';
import { createDb } from './client';

let current: ReturnType<typeof createDb> | undefined;

export function getDb() {
	if (!current) {
		if (!DATABASE_URL) {
			throw new Error('DATABASE_URL is not set');
		}
		current = createDb(DATABASE_URL);
	}
	return current.db;
}

export async function closeDb() {
	const open = current;
	current = undefined;
	await open?.close();
}
