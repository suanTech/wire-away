export type InviteEmailFailed = {
	event: 'invite_email_failed';
	inviteId: string;
	workshopId: string;
	errorName: string;
};

export type Log = (entry: InviteEmailFailed) => void;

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
