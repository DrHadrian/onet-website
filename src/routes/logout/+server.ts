import { redirect, type RequestHandler } from '@sveltejs/kit';
import { SESSION } from '#lib/server/web.ts';

export const POST: RequestHandler = async ({ locals, cookies }) => {
	if (locals.user !== null) await locals.site?.core.accounts.endSession(locals.user.session);
	cookies.delete(SESSION, { path: '/' });
	redirect(303, '/');
};
