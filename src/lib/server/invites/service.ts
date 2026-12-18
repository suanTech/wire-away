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
		mayHoldSession: async (userId: string) => {
			const user = await store.findUser(userId);
			if (!user?.emailVerified) {
				return false;
			}
			if ((await store.countMemberships(userId)) > 0) {
				return true;
			}
			return (await store.findPendingByEmail(normalizeEmail(user.email))).length > 0;
		},
		acceptOnSignIn: (userId: string) => store.transaction((tx) => acceptPending(tx, userId))
	};
}

export type InviteService = ReturnType<typeof createInviteService>;
