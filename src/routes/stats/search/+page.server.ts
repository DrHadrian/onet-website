import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { pages } from '#lib/server/stats/index.ts';
import { area } from '#lib/server/web.ts';
import { profileUrl } from '#lib/stats/links.ts';

/** The search form without scripts: an exact name opens the profile, anything else lists matches. */
export const load: PageServerLoad = async ({ locals, url }) => {
	const { exact, ...found } = pages.search(await area(locals, 'stats').data(), (url.searchParams.get('q') ?? '').trim().slice(0, 32));
	if (exact !== null) redirect(303, profileUrl(exact));
	return found;
};
