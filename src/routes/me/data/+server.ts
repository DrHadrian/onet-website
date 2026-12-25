import type { RequestHandler } from '@sveltejs/kit';
import { ready, signedIn } from '#lib/server/web.ts';

/** Everything the site keeps about the person, as a file. */
export const GET: RequestHandler = async ({ locals, url }) => {
	const user = signedIn(locals, url);
	const body = JSON.stringify(await ready(locals).core.accounts.exportOf(user), null, 2);
	return new Response(body, { headers: { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="o-net-data.json"' } });
};
