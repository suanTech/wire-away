import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemberError } from '#lib/server/invites/service.ts';
import { load } from './+layout.server';

const invites = vi.hoisted(() => ({ membersOf: vi.fn() }));

vi.mock('#lib/server/invites/index.ts', () => ({ getInvites: () => invites }));

type LoadEvent = Parameters<typeof load>[0];

async function run(path: string, signedIn = true) {
	const event = {
		url: new URL(path, 'http://localhost:5173'),
		locals: {
			user: signedIn ? { id: 'u-1', name: 'Ada', email: 'ada@example.com' } : null,
			session: null
		}
	} as unknown as LoadEvent;
	const data = await load(event);
	if (!data) {
		throw new Error('The layout load returned nothing');
	}
	return data;
}

describe('root layout load', () => {
	beforeEach(() => {
		invites.membersOf.mockReset();
	});

	it('returns the user and does not touch members without a sheet', async () => {
		expect(await run('/')).toStrictEqual({
			user: { name: 'Ada', email: 'ada@example.com' },
			workshop: null
		});
		expect(await run('/?sheet=bogus')).toMatchObject({ workshop: null });
		expect(invites.membersOf).not.toHaveBeenCalled();
	});

	it('returns no user and loads nothing when signed out', async () => {
		expect(await run('/?sheet=members', false)).toStrictEqual({ user: null, workshop: null });
		expect(invites.membersOf).not.toHaveBeenCalled();
	});

	it.each(['account', 'members'])('loads the members for the %s sheet', async (sheet) => {
		invites.membersOf.mockResolvedValue({
			workshop: { id: 'w', name: 'Acme' },
			role: 'approver',
			members: [{ userId: 'u-1', name: 'Ada', email: 'ada@example.com', role: 'approver' }],
			pending: [
				{
					id: 'i',
					email: 'p@example.com',
					role: 'reviewer',
					createdAt: new Date('2026-12-01T10:00:00Z')
				}
			]
		});

		const data = await run(`/?sheet=${sheet}`);

		expect(invites.membersOf).toHaveBeenCalledWith({ userId: 'u-1' });
		expect(data.workshop).toStrictEqual({
			state: 'ready',
			workshopName: 'Acme',
			role: 'approver',
			members: [{ name: 'Ada', email: 'ada@example.com', role: 'approver' }],
			pending: [{ email: 'p@example.com', role: 'reviewer', invited: '2026-12-01' }]
		});
	});

	it('turns the refusals into states', async () => {
		invites.membersOf.mockRejectedValueOnce(new MemberError('no_workshop', 'none'));
		invites.membersOf.mockRejectedValueOnce(new MemberError('many_workshops', 'many'));

		expect((await run('/?sheet=members')).workshop).toStrictEqual({ state: 'none' });
		expect((await run('/?sheet=members')).workshop).toStrictEqual({ state: 'many' });
	});

	it('lets unexpected errors through', async () => {
		invites.membersOf.mockRejectedValueOnce(new Error('boom'));

		await expect(run('/?sheet=members')).rejects.toThrow('boom');
	});
});
