import type { WorkshopStore } from './store.ts';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createWorkshopService(store: WorkshopStore) {
	return {
		find: async (ref: string) => {
			const isId = uuidPattern.test(ref);
			const found = isId ? await store.findById(ref) : await store.findByName(ref);
			if (found.length > 1) {
				throw new Error(`More than one workshop is named "${ref}". Pass its id instead.`);
			}
			const [workshop] = found;
			if (!workshop) {
				throw new Error(
					isId
						? `No workshop has id ${ref}.`
						: `No workshop is named "${ref}". Create it first: pnpm workshop:create "${ref}"`
				);
			}
			return workshop;
		},
		create: async (rawName: string) => {
			const name = rawName.trim();
			if (name === '') {
				throw new Error('A workshop needs a name.');
			}
			if ((await store.findByName(name)).length > 0) {
				throw new Error(`A workshop named "${name}" already exists.`);
			}
			const workshop = await store.insert(name);
			if (!workshop) {
				throw new Error('Failed to create workshop');
			}
			return workshop;
		}
	};
}

export type WorkshopService = ReturnType<typeof createWorkshopService>;
