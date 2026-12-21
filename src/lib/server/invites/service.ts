import type { Actor } from '#lib/server/auth/actor.ts';
import { inviteEmail } from '#lib/server/mail/invite-email.ts';
import type { Mailer } from '#lib/server/mail/port.ts';
import type { InviteQueries, InviteStore, Role } from './store.ts';

export type MemberErrorCode = 'forbidden' | 'conflict' | 'no_workshop' | 'many_workshops';

export class MemberError extends Error {
	readonly code: MemberErrorCode;

	constructor(code: MemberErrorCode, message: string) {
		super(message);
		this.name = 'MemberError';
		this.code = code;
	}
}

type InviteLogEntry = {
	event: 'invite_email_failed';
	inviteId: string;
	workshopId: string;
	errorName: string;
};

type UnhandledLogEntry = { event: 'unhandled'; errorName: string; code: string };

export type Log = (entry: InviteLogEntry | UnhandledLogEntry) => void;

export type InviteDeps = { mailer: Mailer; signInUrl: string; log: Log };

type CommittedInvite = {
	invite: { id: string; workshopId: string; email: string; role: Role };
	created: boolean;
	workshopName: string;
	inviterName: string | undefined;
};

type EmailStatus = 'sent' | 'failed';

function normalizeEmail(email: string) {
	return email.trim().toLowerCase();
}

async function acceptPending(store: InviteQueries, userId: string) {
	const user = await store.findUser(userId);
	if (!user?.emailVerified) {
		return 0;
	}
	await store.lockEmail(user.email);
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

async function resolveMembership(
	queries: Pick<InviteQueries, 'listMembershipsOf'>,
	actor: Actor
): Promise<{ workshopId: string; role: Role }> {
	const [only, ...others] = await queries.listMembershipsOf(actor.userId);
	if (!only) {
		throw new MemberError('no_workshop', "You're not in a workshop yet");
	}
	if (others.length > 0) {
		throw new MemberError(
			'many_workshops',
			"You belong to more than one workshop, which isn't supported yet"
		);
	}
	return only;
}

const unavailableAddress = "This address can't be invited. Ask them to contact support.";

async function refuseUnlessFree(
	tx: InviteQueries,
	workshopId: string,
	email: string,
	elsewhereMessage: string
) {
	if (await tx.isMemberByEmail(workshopId, email)) {
		throw new MemberError('conflict', `${email} is already a member of this workshop`);
	}
	if (await tx.belongsElsewhere(workshopId, email)) {
		throw new MemberError('conflict', elsewhereMessage);
	}
}

async function recordInvite(
	tx: InviteQueries,
	input: { workshopId: string; email: string; role: Role }
) {
	const existing = await tx.findPending(input.workshopId, input.email);
	if (existing) {
		if (existing.role !== input.role) {
			throw new MemberError('conflict', `${input.email} was already invited as ${existing.role}`);
		}
		return { invite: existing, created: false };
	}
	const created = await tx.insertPending(input);
	if (!created) {
		throw new MemberError('conflict', `${input.email} already has a pending invite`);
	}
	return { invite: created, created: true };
}

async function deliver(
	deps: InviteDeps,
	committed: Pick<CommittedInvite, 'invite' | 'workshopName' | 'inviterName'>
): Promise<EmailStatus> {
	const { invite } = committed;
	try {
		await deps.mailer.send(
			inviteEmail({
				to: invite.email,
				workshopName: committed.workshopName,
				signInUrl: deps.signInUrl,
				...(committed.inviterName !== undefined && { inviterName: committed.inviterName })
			})
		);
		return 'sent';
	} catch (error) {
		deps.log({
			event: 'invite_email_failed',
			inviteId: invite.id,
			workshopId: invite.workshopId,
			errorName: error instanceof Error ? error.name : 'unknown_error'
		});
		return 'failed';
	}
}

function createInvite(store: InviteStore, deps: InviteDeps) {
	const invite = async (actor: Actor, input: { email: string; role: Role }) => {
		const email = normalizeEmail(input.email);
		const committed = await store.transaction(async (tx): Promise<CommittedInvite> => {
			await tx.lockEmail(email);
			const { workshopId, role } = await resolveMembership(tx, actor);
			if (role !== 'approver') {
				throw new MemberError('forbidden', 'Only approvers can invite people');
			}
			await refuseUnlessFree(tx, workshopId, email, unavailableAddress);
			const recorded = await recordInvite(tx, { workshopId, email, role: input.role });
			const names = await tx.findNames(workshopId, actor.userId);
			return { ...recorded, workshopName: names.workshopName, inviterName: names.userName };
		});
		return {
			invite: committed.invite,
			created: committed.created,
			email: await deliver(deps, committed)
		};
	};
	return invite;
}

function createMembersOf(store: InviteStore) {
	const membersOf = async (actor: Actor) => {
		const { workshopId, role } = await resolveMembership(store, actor);
		const [members, pending, names] = await Promise.all([
			store.listMembers(workshopId),
			role === 'approver' ? store.listPending(workshopId) : Promise.resolve([]),
			store.findNames(workshopId)
		]);
		return { workshop: { id: workshopId, name: names.workshopName }, role, members, pending };
	};
	return membersOf;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveWorkshop(tx: InviteQueries, ref: string) {
	const name = ref.trim();
	if (name === '') {
		throw new MemberError('conflict', 'A workshop needs a name.');
	}
	if (uuidPattern.test(name)) {
		const byId = await tx.findWorkshopById(name);
		if (!byId) {
			throw new MemberError('conflict', `No workshop has id ${name}.`);
		}
		return byId;
	}
	const existing = await tx.findWorkshopByName(name);
	if (existing) {
		return existing;
	}
	await tx.insertWorkshop(name);
	const created = await tx.findWorkshopByName(name);
	if (!created) {
		throw new MemberError('conflict', `Could not create the workshop "${name}".`);
	}
	return created;
}

function createBootstrap(store: InviteStore, deps: InviteDeps) {
	const bootstrapApprover = async (input: { workshop: string; email: string }) => {
		const email = normalizeEmail(input.email);
		const committed = await store.transaction(async (tx): Promise<CommittedInvite> => {
			await tx.lockEmail(email);
			const workshop = await resolveWorkshop(tx, input.workshop);
			await tx.lockWorkshop(workshop.id);
			await tx.deletePendingApproverInvites(workshop.id);
			if (await tx.hasApproverOrAcceptedApproverInvite(workshop.id)) {
				throw new MemberError('conflict', 'This workshop already has an approver');
			}
			await refuseUnlessFree(tx, workshop.id, email, `${email} belongs to another workshop`);
			const recorded = await recordInvite(tx, { workshopId: workshop.id, email, role: 'approver' });
			return { ...recorded, workshopName: workshop.name, inviterName: undefined };
		});
		return {
			invite: committed.invite,
			workshopName: committed.workshopName,
			email: await deliver(deps, committed)
		};
	};
	return bootstrapApprover;
}

export function createInviteService(store: InviteStore, deps: InviteDeps) {
	const currentWorkshop = (actor: Actor) => resolveMembership(store, actor);
	const invite = createInvite(store, deps);
	const membersOf = createMembersOf(store);
	const bootstrapApprover = createBootstrap(store, deps);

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
		invite,
		membersOf,
		currentWorkshop,
		bootstrapApprover,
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
