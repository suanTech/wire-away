import type { InviteQueries, InviteStore, Role } from './store.ts';

function normalizeEmail(email: string) {
	return email.trim().toLowerCase();
}

async function acceptPending(store: InviteQueries, userId: string) {
	const user = await store.findUser(userId);
	if (!user?.emailVerified) {
		return 0;
	}
	const pending = await store.findPendingByEmail(normalizeEmail(user.email));
	if (pending.length === 0) {
		return 0;
	}
	await store.addMemberships(
		pending.map((invite) => ({ userId, workshopId: invite.workshopId, role: invite.role }))
	);
	await store.markAccepted(pending.map((invite) => invite.id));
	return pending.length;
}

export function createInviteService(store: InviteStore) {
	const removeMember = (workshopId: string, userId: string) =>
		store.transaction(async (tx) => {
			await tx.lockUser(userId, 'update');
			const removed = (await tx.deleteMembership(workshopId, userId)) > 0;
			const released = removed && (await tx.countMemberships(userId)) === 0;
			if (released) {
				await tx.deleteSessions(userId);
				await tx.deleteAccounts(userId);
			}
			return { removed, released };
		});

	return {
		invite: async (input: { workshopId: string; email: string; role: Role }) => {
			const email = normalizeEmail(input.email);
			if (await store.isMemberByEmail(input.workshopId, email)) {
				throw new Error(`${email} is already a member of this workshop`);
			}
			const created = await store.insertPending({ ...input, email });
			if (!created) {
				throw new Error(`${email} already has a pending invite to this workshop`);
			}
			return created;
		},
		mayCreateUser: async (user: { email: string; emailVerified: boolean }) =>
			user.emailVerified && (await store.findPendingByEmail(normalizeEmail(user.email))).length > 0,
		hasAccess: (userId: string) => store.hasAccess(userId),
		mayBindAccount: async (userId: string) => {
			if (!(await store.findUser(userId))) {
				return true;
			}
			return (await store.countAccounts(userId)) === 0 && (await store.hasAccess(userId));
		},
		settleSession: (userId: string) =>
			store.transaction(async (tx) => {
				await tx.lockUser(userId, 'share');
				if (!(await tx.hasAccess(userId))) {
					await tx.deleteSessions(userId);
				}
			}),
		revokeSessions: (userId: string) => store.deleteSessions(userId),
		removeMember,
		removeMemberByEmail: async (workshopId: string, rawEmail: string) => {
			const email = normalizeEmail(rawEmail);
			const userId = await store.findUserIdByEmail(email);
			if (!userId) {
				throw new Error(`${email} has no user`);
			}
			const result = await removeMember(workshopId, userId);
			if (!result.removed) {
				throw new Error(`${email} is not a member of this workshop`);
			}
			return result;
		},
		acceptOnSignIn: (userId: string) => store.transaction((tx) => acceptPending(tx, userId))
	};
}

export type InviteService = ReturnType<typeof createInviteService>;
