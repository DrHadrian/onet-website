import type { RequestHandler } from './$types';
import { headSize, imageResponse, parseUuid, skins, upstreamUrl } from '#lib/server/core/heads.ts';

/** A player's head, fetched by this site so browsers never contact the skin service. */
export const GET: RequestHandler = async ({ params, request, locals }) => {
	const [uuid, size] = [parseUuid(params.uuid), headSize(params.size)];
	const shared = locals.user === null;
	if (uuid === null || size === null || locals.site === null || !await locals.site.showsHead(uuid, locals.user)) return imageResponse(null, request, shared);
	return imageResponse(await skins.get(upstreamUrl(locals.config.skins.head, uuid, size)), request, shared);
};
