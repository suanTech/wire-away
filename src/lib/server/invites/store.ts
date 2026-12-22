import { and, asc, eq, exists, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import type { Db } from '#lib/server/db/client.ts';
import {
	accounts,
	invites,
	memberships,
	sessions,
	users,
	workshops
} from '#lib/server/db/schema.ts';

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

function memberReads(db: Db) {
	return {
		listMembershipsOf: (userId: string) =>
			db
				.select({ workshopId: memberships.workshopId, role: memberships.role })
				.from(memberships)
				.where(eq(memberships.userId, userId)),
		findPending: async (workshopId: string, email: string) => {
			const [invite] = await db
				.select()
				.from(invites)
				.where(
					and(
						eq(invites.workshopId, workshopId),
						eq(invites.email, email),
						isNull(invites.acceptedAt)
					)
				);
			return invite;
		},
		belongsElsewhere: async (workshopId: string, email: string) => {
			const member = db
				.select({ one: sql`1` })
				.from(memberships)
				.innerJoin(users, eq(memberships.userId, users.id))
				.where(and(ne(memberships.workshopId, workshopId), eq(users.email, email)));
			const invited = db
				.select({ one: sql`1` })
				.from(invites)
				.where(
					and(
						ne(invites.workshopId, workshopId),
						eq(invites.email, email),
						isNull(invites.acceptedAt)
					)
				);
			const [row] = await db
				.select({ found: sql<boolean>`(${exists(member)} or ${exists(invited)})` })
				.from(sql`(select 1) as one`);
			return row?.found === true;
		},
		hasApproverOrAcceptedApproverInvite: async (workshopId: string) => {
			const approvers = await db
				.select({ userId: memberships.userId })
				.from(memberships)
				.where(and(eq(memberships.workshopId, workshopId), eq(memberships.role, 'approver')));
			const accepted = await db
				.select({ id: invites.id })
				.from(invites)
				.where(
					and(
						eq(invites.workshopId, workshopId),
						eq(invites.role, 'approver'),
						isNotNull(invites.acceptedAt)
					)
				);
			return approvers.length > 0 || accepted.length > 0;
		}
	};
}

function workshopQueries(db: Db) {
	return {
		findWorkshopById: async (id: string) => {
			const [workshop] = await db.select().from(workshops).where(eq(workshops.id, id));
			return workshop;
		},
		findWorkshopByName: async (name: string) => {
			const [workshop] = await db
				.select()
				.from(workshops)
				.where(sql`lower(btrim(${workshops.name})) = lower(btrim(${name}))`);
			return workshop;
		},
		insertWorkshop: async (name: string) => {
			await db.insert(workshops).values({ name: name.trim() }).onConflictDoNothing();
		}
	};
}

function memberLists(db: Db) {
	return {
		listMembers: (workshopId: string) =>
			db
				.select({
					userId: users.id,
					name: users.name,
					email: users.email,
					role: memberships.role
				})
				.from(memberships)
				.innerJoin(users, eq(memberships.userId, users.id))
				.where(eq(memberships.workshopId, workshopId))
				.orderBy(asc(memberships.createdAt), asc(users.email)),
		listPending: (workshopId: string) =>
			db
				.select({
					id: invites.id,
					email: invites.email,
					role: invites.role,
					createdAt: invites.createdAt
				})
				.from(invites)
				.where(and(eq(invites.workshopId, workshopId), isNull(invites.acceptedAt)))
				.orderBy(asc(invites.createdAt), asc(invites.email)),
		findNames: async (workshopId: string, userId?: string) => {
			const [workshop] = await db
				.select({ name: workshops.name })
				.from(workshops)
				.where(eq(workshops.id, workshopId));
			const [user] = userId
				? await db.select({ name: users.name }).from(users).where(eq(users.id, userId))
				: [];
			return { workshopName: workshop?.name ?? '', userName: user?.name };
		}
	};
}

function writeQueries(db: Db) {
	return {
		lockUser: async (userId: string, mode: 'update' | 'share') => {
			await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).for(mode);
		},
		lockEmail: async (email: string) => {
			await db.execute(
				sql`select pg_advisory_xact_lock(hashtext('wireaway:invite-email'), hashtext(${email.trim().toLowerCase()}))`
			);
		},
		lockWorkshop: async (workshopId: string) => {
			await db
				.select({ id: workshops.id })
				.from(workshops)
				.where(eq(workshops.id, workshopId))
				.for('no key update');
		},
		deletePendingApproverInvites: async (workshopId: string) => {
			await db
				.delete(invites)
				.where(
					and(
						eq(invites.workshopId, workshopId),
						eq(invites.role, 'approver'),
						isNull(invites.acceptedAt)
					)
				);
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
	return {
		...readQueries(db),
		...memberReads(db),
		...memberLists(db),
		...workshopQueries(db),
		...writeQueries(db)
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
