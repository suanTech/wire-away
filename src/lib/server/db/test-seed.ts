import type { Db } from './client';
import { invites } from './schema';
import { one } from './test-db';

export async function seedInvite(
	db: Db,
	input: { workshopId: string; email: string; role: 'reviewer' | 'approver' }
) {
	return one(
		await db
			.insert(invites)
			.values({ ...input, email: input.email.trim().toLowerCase() })
			.returning()
	);
}
