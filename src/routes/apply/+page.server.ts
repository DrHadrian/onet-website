import type { PageServerLoad } from './$types';
import { area, contentFor } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { forms } = area(locals, 'applications');
	const { content } = await contentFor(locals, url);
	return { steps: content.parts.join.steps, forms: (await forms.all()).filter((f) => f.open).map((f) => ({ slug: f.slug, title: f.definition.title, intro: f.definition.intro })) };
};
