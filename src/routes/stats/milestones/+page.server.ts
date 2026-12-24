import type { PageServerLoad } from './$types';
import { pages } from '#lib/server/stats/index.ts';
import { area } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals }) => pages.milestones(await area(locals, 'stats').data());
