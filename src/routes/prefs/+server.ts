import { redirect, type RequestHandler } from '@sveltejs/kit';
import { localPath, writePrefs } from '#lib/server/core/requests.ts';

/** Language and colours from the display menu; back to the page it came from. */
export const POST: RequestHandler = async ({ request, cookies, locals }) => {
	const form = await request.formData();
	writePrefs(cookies, form, locals.config.origin);
	redirect(303, localPath(form.get('back')));
};
