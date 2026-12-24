import type { RequestHandler } from './$types';
import { area } from '#lib/server/web.ts';

/** Takes a picture out of a form that isn't sent yet. The answer is the same when there was none. */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const { pictures } = area(locals, 'applications');
	if (locals.user === null) return new Response(null, { status: 401 });
	await pictures.remove(locals.user.id, params.id);
	return new Response(null, { status: 204 });
};
