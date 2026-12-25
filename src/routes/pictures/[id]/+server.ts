import type { RequestHandler } from './$types';

/** A picture from the content. Its id never gets another picture, so browsers may keep it. */
export const GET: RequestHandler = async ({ params, locals }) => {
	const picture = await locals.site?.content?.picture(params.id) ?? null;
	if (picture === null) return new Response(null, { status: 404 });
	return new Response(new Uint8Array(picture), { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable' } });
};
