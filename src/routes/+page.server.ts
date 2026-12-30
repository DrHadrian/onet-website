import type { PageServerLoad } from './$types';
import { pages } from '#lib/server/stats/index.ts';
import { contentFor } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { preview, content } = await contentFor(locals, url);
	const { parts, shown, launch, sizes } = content;
	const headline = launch.open ? { ...parts.headline, ...parts.open } : parts.headline;
	// Only what is on the page is sent to the browser.
	const part = <Id extends (typeof shown)[number]>(id: Id) => (shown.includes(id) ? parts[id] : null);
	const onPage = [headline.picture, ...(part('pictures')?.items.map((item) => item.picture) ?? [])];
	const stats = shown.includes('week') ? await locals.site?.stats?.data() : undefined;
	return {
		week: stats === undefined || stats.published === null ? null : { title: parts.week.title, leaders: pages.start(stats).leaders }, unit: locals.unit,
		preview, headline, launch, sizes: Object.fromEntries(Object.entries(sizes).filter(([id]) => onPage.includes(id))), timeZone: locals.config.timeZone,
		about: part('about'), join: part('join'), expect: part('expect'), pictures: part('pictures'), events: part('events'), team: part('team'), questions: part('questions')
	};
};
