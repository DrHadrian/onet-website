import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { icons, pages } from '#lib/server/stats/index.ts';
import { area } from '#lib/server/web.ts';
import { profileUrl } from '#lib/stats/links.ts';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const query = url.searchParams;
	const options = { period: query.get('period'), list: query.get('list'), filter: (query.get('filter') ?? '').slice(0, 64), all: query.get('all') === '1' };
	const found = pages.profile(await area(locals, 'stats').data(), params.name, options, await icons()) ?? error(404, 'player');
	if (found.player.name !== params.name) redirect(301, profileUrl(found.player.name) + url.search);
	return found;
};
