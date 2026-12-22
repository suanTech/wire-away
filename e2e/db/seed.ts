import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { createDb, type Db } from '#lib/server/db/client.ts';
import { invites, memberships, sessions, users, workshops } from '#lib/server/db/schema.ts';
import { assertE2eDatabaseUrl, assertFakeEmail } from './guard.ts';

type Role = 'approver' | 'reviewer';

type Person = { id: string; name: string; email: string; role: Role };

export type SeededWorkshop = {
	workshop: { id: string; name: string };
	approver: Person;
	reviewer: Person;
	invite: { email: string; role: Role; createdAt: Date };
};

const inviteCreatedAt = new Date('2026-03-14T23:30:00.000Z');

const casts = {
	first: { approver: 'Ada Approver', reviewer: 'Rex Reviewer' },
	second: { approver: 'Nia Neighbour', reviewer: 'Oscar Outsider' }
};

const longName = 'Ada Approver-With-An-Exceptionally-Long-Family-Name-For-Wrapping';

export function openSeedDb(url: string) {
	return createDb(assertE2eDatabaseUrl(url));
}

export async function seedMember(
	db: Db,
	input: { workshopId: string; name: string; email: string; role: Role }
): Promise<Person> {
	const email = assertFakeEmail(input.email);
	const [user] = await db
		.insert(users)
		.values({ email, name: input.name, emailVerified: true })
		.returning({ id: users.id });
	if (!user) {
		throw new Error('Seeding a user returned no row');
	}
	await db
		.insert(memberships)
		.values({ userId: user.id, workshopId: input.workshopId, role: input.role });
	return { id: user.id, name: input.name, email, role: input.role };
}

export async function seedInvite(
	db: Db,
	input: { workshopId: string; email: string; role: Role; createdAt?: Date }
) {
	const email = assertFakeEmail(input.email);
	const createdAt = input.createdAt ?? new Date();
	await db
		.insert(invites)
		.values({ workshopId: input.workshopId, email, role: input.role, createdAt });
	return { email, role: input.role, createdAt };
}

export async function seedWorkshop(
	db: Db,
	options: { longNames?: boolean; cast?: 'first' | 'second' } = {}
): Promise<SeededWorkshop> {
	const names = casts[options.cast ?? 'first'];
	const suffix = randomUUID().slice(0, 8);
	const name = `E2E ${suffix}`;
	const [workshop] = await db.insert(workshops).values({ name }).returning({ id: workshops.id });
	if (!workshop) {
		throw new Error('Seeding a workshop returned no row');
	}
	const local = options.longNames === true ? 'ada.approver.with.a.very.long.address' : 'ada';
	const approver = await seedMember(db, {
		workshopId: workshop.id,
		name: options.longNames === true ? longName : names.approver,
		email: `${local}-${suffix}@example.test`,
		role: 'approver'
	});
	const reviewer = await seedMember(db, {
		workshopId: workshop.id,
		name: names.reviewer,
		email: `rex-${suffix}@example.test`,
		role: 'reviewer'
	});
	const invite = await seedInvite(db, {
		workshopId: workshop.id,
		email: `invitee-${suffix}@example.test`,
		role: 'reviewer',
		createdAt: inviteCreatedAt
	});
	return { workshop: { id: workshop.id, name }, approver, reviewer, invite };
}

export async function seedSession(db: Db, userId: string) {
	const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
	if (!user) {
		throw new Error('Cannot open a session for an unknown user');
	}
	assertFakeEmail(user.email);
	const token = randomBytes(16).toString('hex');
	await db
		.insert(sessions)
		.values({ userId, token, expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
	return token;
}
