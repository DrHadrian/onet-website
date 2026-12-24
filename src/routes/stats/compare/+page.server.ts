import type { PageServerLoad } from './$types';
import { pages } from '#lib/server/stats/index.ts';
import { area } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const name = (key: string) => (url.searchParams.get(key) ?? '').trim().slice(0, 32);
	return pages.compare(await area(locals, 'stats').data(), name('a'), name('b'), url.searchParams.get('period'));
};
