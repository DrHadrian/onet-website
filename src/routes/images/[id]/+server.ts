import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { area, orError } from '#lib/server/web.ts';

/** A picture from an application. Strangers get the same answer whether it exists or not. */
export const GET: RequestHandler = async ({ params, locals }) => {
	const { pictures } = area(locals, 'applications');
	if (locals.user === null) error(404, 'not-found');
	const data = await orError(pictures.read(locals.user, params.id));
	return new Response(new Uint8Array(data), { headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=3600', 'content-security-policy': "default-src 'none'" } });
};
