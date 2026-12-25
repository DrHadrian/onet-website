import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { area, orFail, staff, text } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = staff(locals, url, 'forms');
	const { forms, review } = area(locals, 'applications');
	const counts = await review.counts(user);
	return { forms: (await forms.all()).map((f) => ({ id: f.id, slug: f.slug, open: f.open, title: f.definition.title, waiting: counts[f.id] ?? 0 })), origin: locals.config.origin ?? url.origin };
};

export const actions: Actions = {
	create: async ({ request, locals, url }) => {
		const user = staff(locals, url, 'forms');
		const slug = text(await request.formData(), 'slug', 60).trim();
		const result = await orFail(() => area(locals, 'applications').forms.create(user, slug));
		if (!result.ok) return result.failure;
		redirect(303, `/staff/forms/${result.value.id}`);
	},
	open: async ({ request, locals, url }) => {
		const user = staff(locals, url, 'forms');
		const form = await request.formData();
		const result = await orFail(() => area(locals, 'applications').forms.open(user, text(form, 'id', 36), form.get('open') === 'yes'));
		if (!result.ok) return result.failure;
		redirect(303, '/staff/forms');
	}
};
