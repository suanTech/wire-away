import { error } from '@sveltejs/kit';

declare const actorBrand: unique symbol;

export type Actor = { readonly userId: string; readonly [actorBrand]: true };

export function requireActor(locals: { user: { id: string } | null }): Actor {
	if (!locals.user) {
		error(401, 'Not signed in');
	}
	return { userId: locals.user.id } as Actor;
}
