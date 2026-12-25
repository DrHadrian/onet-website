import { redirect, type RequestHandler } from '@sveltejs/kit';
import { orFail, ready, signedIn } from '#lib/server/web.ts';

/** Everything the site keeps about the person, as a file. While an area is off, My account says why there is none. */
export const GET: RequestHandler = async ({ locals, url }) => {
	const user = signedIn(locals, url);
	const result = await orFail(() => ready(locals).core.accounts.exportOf(user));
	if (!result.ok) redirect(303, '/me#data');
	return new Response(JSON.stringify(result.value, null, 2), { headers: { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="o-net-data.json"' } });
};
