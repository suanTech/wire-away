import type { HandleServerError } from '@sveltejs/kit/hooks';
import { guard } from '#lib/server/auth/index.ts';
import { describeUnhandled, log } from '#lib/server/log.ts';

export const handle = guard;

export const handleError: HandleServerError = ({ error }) => {
	log(describeUnhandled(error));
	return { message: 'Something went wrong' };
};
