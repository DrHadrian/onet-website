import type { RequestHandler } from './$types';
import { imageResponse, parseUuid, skins, upstreamUrl } from '#lib/server/core/heads.ts';
import { area } from '#lib/server/web.ts';

/** A player's whole skin, fetched by this site so browsers never contact the skin service. Only for public profiles. */
export const GET: RequestHandler = async ({ params, request, locals }) => {
	const uuid = parseUuid(params.uuid);
	if (uuid === null || !await area(locals, 'stats').showsBody(uuid)) return imageResponse(null, request);
	return imageResponse(await skins.get(upstreamUrl(locals.config.skins.body, uuid)), request);
};
