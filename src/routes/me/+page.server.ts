import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { area, orFail, ready, SESSION, signedIn, text } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = signedIn(locals, url);
	// While an area is off, only its part of the page is missing.
	return { name: user.name, applications: await ready(locals).applications?.sending.mine(user.id) ?? null, sent: url.searchParams.has('sent') };
};

export const actions = {
	withdraw: async ({ request, locals, url }) => {
		const user = signedIn(locals, url);
		const id = text(await request.formData(), 'id', 36);
		const result = await orFail(() => area(locals, 'applications').sending.withdraw(user, id));
		if (!result.ok) return result.failure;
		redirect(303, '/me');
	},
	delete: async ({ request, locals, url, cookies }) => {
		const user = signedIn(locals, url);
		if ((await request.formData()).get('sure') !== 'yes') return fail(400, { unsure: true });
		await ready(locals).core.accounts.remove(user);
		cookies.delete(SESSION, { path: '/' });
		redirect(303, '/');
	}
} satisfies Actions;
