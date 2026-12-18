import { and, eq, exists, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '#lib/server/db/client.ts';
import { accounts, invites, memberships, sessions, users } from '#lib/server/db/schema.ts';

export type Role = (typeof invites.$inferInsert)['role'];

function readQueries(db: Db) {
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
		countAccounts: async (userId: string) => db.$count(accounts, eq(accounts.userId, userId)),
		hasAccess: async (userId: string) => {
			const rows = await db
				.select({ id: users.id })
				.from(users)
				.where(
					and(
						eq(users.id, userId),
						eq(users.emailVerified, true),
						or(
							exists(
								db
									.select({ one: sql`1` })
									.from(memberships)
									.where(eq(memberships.userId, users.id))
							),
							exists(
								db
									.select({ one: sql`1` })
									.from(invites)
									.where(and(eq(invites.email, users.email), isNull(invites.acceptedAt)))
							)
						)
					)
				);
			return rows.length > 0;
		},
		findUserIdByEmail: async (email: string) => {
			const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
			return user?.id;
		},
		isMemberByEmail: async (workshopId: string, email: string) => {
			const rows = await db
				.select({ userId: memberships.userId })
				.from(memberships)
				.innerJoin(users, eq(memberships.userId, users.id))
				.where(and(eq(memberships.workshopId, workshopId), eq(users.email, email)));
			return rows.length > 0;
		}
	};
}

function writeQueries(db: Db) {
	return {
		lockUser: async (userId: string, mode: 'update' | 'share') => {
			await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).for(mode);
		},
		deleteMembership: async (workshopId: string, userId: string) => {
			const removed = await db
				.delete(memberships)
				.where(and(eq(memberships.workshopId, workshopId), eq(memberships.userId, userId)))
				.returning({ userId: memberships.userId });
			return removed.length;
		},
		deleteSessions: async (userId: string) => {
			await db.delete(sessions).where(eq(sessions.userId, userId));
		},
		deleteAccounts: async (userId: string) => {
			await db.delete(accounts).where(eq(accounts.userId, userId));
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

function queries(db: Db) {
	return { ...readQueries(db), ...writeQueries(db) };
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
