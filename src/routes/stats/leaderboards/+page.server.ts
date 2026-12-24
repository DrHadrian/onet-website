import type { PageServerLoad } from './$types';
import { pages } from '#lib/server/stats/index.ts';
import { area } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals, url }) => pages.boards(await area(locals, 'stats').data(), url.searchParams.get('period'));
