import type { Log } from './invites/service.ts';

export const log: Log = (entry) => {
	console.error(
		JSON.stringify({
			event: entry.event,
			inviteId: entry.inviteId,
			workshopId: entry.workshopId,
			errorName: entry.errorName
		})
	);
};
