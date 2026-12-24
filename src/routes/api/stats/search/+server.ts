import type { RequestHandler } from '@sveltejs/kit';
import { pages } from '#lib/server/stats/index.ts';
import { area } from '#lib/server/web.ts';

/** Names for the search field while someone types. */
export const GET: RequestHandler = async ({ locals, url }) =>
	Response.json(pages.suggestions(await area(locals, 'stats').data(), (url.searchParams.get('q') ?? '').slice(0, 32)), { headers: { 'cache-control': 'no-store' } });
