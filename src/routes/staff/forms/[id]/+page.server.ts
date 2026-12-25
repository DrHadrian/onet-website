import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { area, orError, orFail, ready, staff, text } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals, url, params }) => {
	staff(locals, url, 'forms');
	const form = await orError(area(locals, 'applications').forms.get('id', params.id));
	const { discord } = ready(locals).core;
	return { form, roles: discord.bot ? await discord.guildRoles().catch(() => []) : [], origin: locals.config.origin ?? url.origin };
};

export const actions: Actions = {
	save: async ({ request, locals, url, params }) => {
		const user = staff(locals, url, 'forms');
		const data = await request.formData();
		let definition: unknown = null;
		try { definition = JSON.parse(text(data, 'definition', 500_000)); } catch { /* reported as invalid below */ }
		const result = await orFail(() => area(locals, 'applications').forms.save(user, params.id, Number(data.get('version')), text(data, 'slug', 60).trim(), definition));
		return result.ok ? { saved: true } : result.failure;
	},
	delete: async ({ locals, url, params }) => {
		const user = staff(locals, url, 'forms');
		const result = await orFail(() => area(locals, 'applications').forms.delete(user, params.id));
		if (!result.ok) return result.failure;
		redirect(303, '/staff/forms');
	}
};
