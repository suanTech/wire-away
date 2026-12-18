import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '#lib/server/db/client.ts';
import { invites, memberships, users } from '#lib/server/db/schema.ts';

export type Role = (typeof invites.$inferInsert)['role'];

function queries(db: Db) {
	return {
		findUser: async (userId: string) => {
			const [user] = await db
				.select({ id: users.id, email: users.email, emailVerified: users.emailVerified })
				.from(users)
				.where(eq(users.id, userId));
			return user;
		},
		findPendingByEmail: (email: string) =>
			db
				.select({ id: invites.id, workshopId: invites.workshopId, role: invites.role })
				.from(invites)
				.where(and(eq(invites.email, email), isNull(invites.acceptedAt)))
				.for('update'),
		countMemberships: async (userId: string) =>
			db.$count(memberships, eq(memberships.userId, userId)),
		isMemberByEmail: async (workshopId: string, email: string) => {
			const rows = await db
				.select({ userId: memberships.userId })
				.from(memberships)
				.innerJoin(users, eq(memberships.userId, users.id))
				.where(and(eq(memberships.workshopId, workshopId), eq(sql`lower(${users.email})`, email)));
			return rows.length > 0;
		},
		insertPending: async (invite: { workshopId: string; email: string; role: Role }) => {
			const [created] = await db.insert(invites).values(invite).onConflictDoNothing().returning();
			return created;
		},
		addMemberships: async (rows: { userId: string; workshopId: string; role: Role }[]) => {
			await db.insert(memberships).values(rows).onConflictDoNothing();
		},
		markAccepted: async (ids: string[]) => {
			await db.update(invites).set({ acceptedAt: new Date() }).where(inArray(invites.id, ids));
		}
	};
}

export type InviteQueries = ReturnType<typeof queries>;

export function createInviteStore(db: Db) {
	return {
		...queries(db),
		transaction: <T>(run: (tx: InviteQueries) => Promise<T>) =>
			db.transaction((tx) => run(queries(tx)))
	};
}

export type InviteStore = ReturnType<typeof createInviteStore>;
