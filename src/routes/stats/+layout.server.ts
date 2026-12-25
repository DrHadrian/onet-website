import type { LayoutServerLoad } from './$types';
import { area } from '#lib/server/web.ts';

/** Depends on the address, so it loads again with every page: the time in the footer belongs to the numbers above it. */
export const load: LayoutServerLoad = async ({ locals, url }) => {
	const { published, plugin, timeZone } = await area(locals, 'stats').data();
	return { stats: { published, plugin, timeZone }, unit: locals.unit, part: url.pathname.split('/')[2] ?? '' };
};
