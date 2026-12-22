type Role = 'reviewer' | 'approver';

export type WorkshopMembers =
	| {
			state: 'ready';
			workshopName: string;
			role: Role;
			members: { name: string; email: string; role: Role }[];
			pending: { email: string; role: Role; invited: string }[];
	  }
	| { state: 'none' }
	| { state: 'many' };
