import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isPart, isSwitched, type PartId } from '#lib/content.ts';
import { contentEditor, contentFor, orFail, text } from '#lib/server/web.ts';

/** The tabs, and the parts behind each. */
const PAGES = { home: ['headline', 'open', 'about', 'join', 'expect', 'pictures', 'events', 'week', 'team', 'questions'], rules: ['rules'], imprint: ['imprint'], privacy: ['privacy'], launch: ['launch'] } as const satisfies Record<string, readonly PartId[]>;
/** Where a part can be seen. */
const SEEN = { rules: '/rules', imprint: '/imprint', privacy: '/privacy' } as Partial<Record<PartId, string>>;

const partOf = (url: URL): PartId => { const wanted = url.searchParams.get('part') ?? ''; return isPart(wanted) ? wanted : 'headline'; };
const back = (id: PartId, how: string) => redirect(303, `/staff/content?part=${id}&${how}#fields`);

export const load: PageServerLoad = async ({ locals, url }) => {
	const { user, content } = contentEditor(locals, url);
	const id = partOf(url);
	const parts = await content.parts(user);
	const page = (Object.keys(PAGES) as (keyof typeof PAGES)[]).find((p) => (PAGES[p] as readonly PartId[]).includes(id))!;
	const { launch, sizes } = (await contentFor(locals, url)).content;
	return {
		id, page, pages: Object.entries(PAGES).map(([name, [first]]) => ({ name: name as keyof typeof PAGES, first })), sizes, launch, timeZone: locals.config.timeZone,
		list: PAGES[page].map((p) => ({ id: p, shown: parts[p].shown, empty: parts[p].empty, switched: isSwitched(p) })),
		open: parts[id], draft: await content.draftOf(user, id), history: await content.history(user, id), saved: url.searchParams.has('saved')
	};
};

export const actions = {
	save: async ({ request, locals, url }) => {
		const { user, content } = contentEditor(locals, url);
		const [id, form] = [partOf(url), await request.formData()];
		const result = await orFail(async () => content.save(user, id, Number(form.get('version')), json(form)));
		if (!result.ok) return result.failure;
		back(id, 'saved');
	},
	preview: async ({ request, locals, url }) => {
		const { user, content } = contentEditor(locals, url);
		const id = partOf(url);
		await content.draft(user, id, json(await request.formData()));
		redirect(303, `${SEEN[id] ?? '/'}?preview=${id}`);
	},
	discard: async ({ locals, url }) => {
		const { user, content } = contentEditor(locals, url);
		const id = partOf(url);
		await content.dropDraft(user, id);
		redirect(303, `/staff/content?part=${id}#fields`);
	},
	show: async ({ request, locals, url }) => {
		const { user, content } = contentEditor(locals, url);
		const form = await request.formData();
		const id = text(form, 'id', 20);
		const result = await orFail(async () => { if (isPart(id)) await content.show(user, id, form.get('on') === 'yes'); });
		if (!result.ok) return result.failure;
		back(partOf(url), 'saved');
	},
	back: async ({ request, locals, url }) => {
		const { user, content } = contentEditor(locals, url);
		const [id, form] = [partOf(url), await request.formData()];
		const result = await orFail(async () => content.bringBack(user, id, Number(form.get('entry'))));
		if (!result.ok) return result.failure;
		back(id, 'saved');
	}
} satisfies Actions;

/** The editor sends the whole part at once. What isn't readable counts as empty and is refused as such. */
function json(form: FormData): unknown {
	try { return JSON.parse(text(form, 'value', 500_000)); } catch { return null; }
}
