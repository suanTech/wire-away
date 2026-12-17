import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from './client.ts';
import { invites, memberships, users, workshops } from './schema.ts';

export type Role = (typeof invites.$inferInsert)['role'];

function normalizeEmail(email: string) {
	return email.trim().toLowerCase();
}

export async function hasPendingInvite(db: Db, email: string) {
	const rows = await db
		.select({ id: invites.id })
		.from(invites)
		.where(and(eq(invites.email, normalizeEmail(email)), isNull(invites.acceptedAt)))
		.limit(1);
	return rows.length > 0;
}

export async function acceptPendingInvites(db: Db, userId: string) {
	return db.transaction(async (tx) => {
		const pending = await tx
			.select({ id: invites.id, workshopId: invites.workshopId, role: invites.role })
			.from(invites)
			.innerJoin(users, eq(invites.email, sql`lower(${users.email})`))
			.where(and(eq(users.id, userId), isNull(invites.acceptedAt)))
			.for('update', { of: invites });
		if (pending.length === 0) {
			return 0;
		}
		await tx
			.insert(memberships)
			.values(
				pending.map((invite) => ({ userId, workshopId: invite.workshopId, role: invite.role }))
			)
			.onConflictDoNothing();
		await tx
			.update(invites)
			.set({ acceptedAt: new Date() })
			.where(
				inArray(
					invites.id,
					pending.map((invite) => invite.id)
				)
			);
		return pending.length;
	});
}

export async function createInvite(
	db: Db,
	invite: { workshopId: string; email: string; role: Role }
) {
	const [created] = await db
		.insert(invites)
		.values({ ...invite, email: normalizeEmail(invite.email) })
		.onConflictDoNothing()
		.returning();
	if (!created) {
		throw new Error(`${normalizeEmail(invite.email)} is already invited to this workshop`);
	}
	return created;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function findOrCreateWorkshop(db: Db, ref: string) {
	const found = await db
		.select()
		.from(workshops)
		.where(uuidPattern.test(ref) ? eq(workshops.id, ref) : eq(workshops.name, ref));
	if (found.length > 1) {
		throw new Error(`More than one workshop is named "${ref}". Pass its id instead.`);
	}
	const [existing] = found;
	if (existing) {
		return { workshop: existing, created: false };
	}
	if (uuidPattern.test(ref)) {
		throw new Error(`No workshop has id ${ref}`);
	}
	const [workshop] = await db.insert(workshops).values({ name: ref }).returning();
	if (!workshop) {
		throw new Error('Failed to create workshop');
	}
	return { workshop, created: true };
}
