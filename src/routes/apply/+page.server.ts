import type { PageServerLoad } from './$types';
import { area } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals }) => {
	const { forms, config } = area(locals, 'applications');
	return { invite: config.invite, forms: (await forms.all()).filter((f) => f.open).map((f) => ({ slug: f.slug, title: f.definition.title, intro: f.definition.intro })) };
};
