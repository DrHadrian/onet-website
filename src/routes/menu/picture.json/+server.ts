import type { RequestHandler } from '@sveltejs/kit';

/**
 * What the modpack's main menu shows this hour. The address is in every installed modpack and must never change, nor may
 * its answer: always these three fields, always text, and 404 (never an error page) when there is no picture. See docs/api.md.
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	const headers = { 'cache-control': 'no-store' };
	const now = await locals.site?.content?.menuNow() ?? null;
	if (now === null) return new Response(null, { status: 404, headers });
	return Response.json({ version: 1, builder: now.builder, picture: `${locals.config.origin ?? url.origin}/menu/pictures/${now.id}.jpg` }, { headers });
};
