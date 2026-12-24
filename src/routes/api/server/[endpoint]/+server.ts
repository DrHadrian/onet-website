import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ENDPOINTS } from '#lib/server/stats/index.ts';
import { area } from '#lib/server/web.ts';

/** The oStats plugin sends the stats here (`publish`) and asks for settings changes (`poll`). Signed instead of an Origin or a cookie. */
export const POST: RequestHandler = ({ locals, params, request, getClientAddress }) => {
	const endpoint = ENDPOINTS.find((e) => e === params.endpoint) ?? error(404, 'not-found');
	return area(locals, 'stats').serve(endpoint, request, getClientAddress);
};
