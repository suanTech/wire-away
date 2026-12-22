import { afterEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
	DATABASE_URL: 'postgres://example.test/db'
}));
const created = vi.hoisted(() => ({ close: vi.fn(() => Promise.resolve()), count: 0 }));

vi.mock('$app/env/private', () => env);
vi.mock('./client', () => ({
	createDb: () => {
		created.count += 1;
		return { db: {}, close: created.close };
	}
}));

const EVENT = 'sveltekit:shutdown';
const emitter: NodeJS.EventEmitter = process;

async function load() {
	vi.resetModules();
	return import('./index.ts');
}

describe('database client lifecycle', () => {
	afterEach(() => {
		process.removeAllListeners(EVENT);
		created.close.mockClear();
		created.count = 0;
		env.DATABASE_URL = 'postgres://example.test/db';
	});

	it('closes the client when the server shuts down', async () => {
		const { getDb } = await load();
		getDb();

		emitter.emit(EVENT);
		await vi.waitFor(() => {
			expect(created.close).toHaveBeenCalledTimes(1);
		});
	});

	it('registers one shutdown listener however often the client is requested', async () => {
		const { getDb } = await load();
		getDb();
		getDb();

		expect(process.listenerCount(EVENT)).toBe(1);
		expect(created.count).toBe(1);
	});

	it('registers nothing until a client exists', async () => {
		await load();

		expect(process.listenerCount(EVENT)).toBe(0);
	});

	it('does not register when the database is not configured', async () => {
		env.DATABASE_URL = '';
		const { getDb } = await load();

		expect(() => getDb()).toThrow('DATABASE_URL is not set');
		expect(process.listenerCount(EVENT)).toBe(0);
	});

	it('does not close twice when closed by hand before shutdown', async () => {
		const { getDb, closeDb } = await load();
		getDb();
		await closeDb();
		expect(process.listenerCount(EVENT)).toBe(0);
		emitter.emit(EVENT);

		expect(created.close).toHaveBeenCalledTimes(1);
		expect(process.listenerCount(EVENT)).toBe(0);
	});

	it('closing without a client is harmless', async () => {
		const { closeDb } = await load();

		await expect(closeDb()).resolves.toBeUndefined();
		expect(created.close).not.toHaveBeenCalled();
	});
});
