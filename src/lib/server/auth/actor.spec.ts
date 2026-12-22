import { isHttpError } from '@sveltejs/kit';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { requireActor, type Actor } from './actor.ts';

describe('actor', () => {
	it('is not a plain object', () => {
		expectTypeOf<{ userId: string }>().not.toExtend<Actor>();
		expect(requireActor).toBeTypeOf('function');
	});

	it('comes from the signed-in user in locals', () => {
		expect(requireActor({ user: { id: 'u-1' } })).toMatchObject({ userId: 'u-1' });
	});

	it('refuses a request with no user', () => {
		let thrown: unknown = null;
		try {
			requireActor({ user: null });
		} catch (error) {
			thrown = error;
		}

		expect(isHttpError(thrown, 401)).toBe(true);
	});
});
