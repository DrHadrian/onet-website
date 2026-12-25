import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { pages } from '#lib/server/stats/index.ts';
import { area } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals, params, url }) =>
	pages.board(await area(locals, 'stats').data(), params.stat, url.searchParams.get('period')) ?? error(404, 'board');
