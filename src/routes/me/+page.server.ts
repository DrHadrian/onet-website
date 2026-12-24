import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { ready, SESSION, signedIn } from '#lib/server/web.ts';

export const load: PageServerLoad = ({ locals, url }) => ({ name: signedIn(locals, url).name });

export const actions = {
	delete: async ({ request, locals, url, cookies }) => {
		const user = signedIn(locals, url);
		if ((await request.formData()).get('sure') !== 'yes') return fail(400, { unsure: true });
		await ready(locals).core.accounts.remove(user);
		cookies.delete(SESSION, { path: '/' });
		redirect(303, '/');
	}
} satisfies Actions;
