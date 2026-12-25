import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from './$types';
import { area } from '#lib/server/web.ts';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Accepted players for oNetwork's whitelist module. The proxy asks for the list; nothing is pushed. */
export const GET: RequestHandler = async ({ request, locals }) => {
	const { config, whitelist } = area(locals, 'applications');
	const expected = config.networkToken;
	const given = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
	if (expected === null || !timingSafeEqual(digest(given), digest(expected))) return Response.json({ error: 'unauthorized' }, { status: 401 });
	return Response.json({ version: 1, players: await whitelist.accepted() });
};
