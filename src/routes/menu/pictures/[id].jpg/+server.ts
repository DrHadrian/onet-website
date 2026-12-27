import type { RequestHandler } from './$types';

/** A build for the modpack's main menu, for as long as it is in the list. Nobody may keep it: once removed, it must be gone at once. */
export const GET: RequestHandler = async ({ params, locals }) => {
	const headers = { 'cache-control': 'no-store' };
	const jpeg = await locals.site?.content?.menuJpeg(params.id) ?? null;
	if (jpeg === null) return new Response(null, { status: 404, headers });
	return new Response(new Uint8Array(jpeg), { headers: { ...headers, 'content-type': 'image/jpeg' } });
};
