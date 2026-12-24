import { redirect, type RequestHandler } from '@sveltejs/kit';
import { WEB_LIFE_SECONDS } from '#lib/server/core/accounts.ts';
import { CALLBACK, finish, LOGIN } from '#lib/server/core/login.ts';
import { cookieOptions } from '#lib/server/core/requests.ts';
import { ready, SESSION } from '#lib/server/web.ts';

/** Discord sends people back here. The address is registered in the Discord application. */
export const GET: RequestHandler = async ({ url, locals, cookies }) => {
	const { accounts, discord, config } = ready(locals).core;
	const login = finish(cookies.get(LOGIN), url.searchParams);
	cookies.delete(LOGIN, { path: '/auth' });
	const back = (error: string) => `/login?error=${error}&next=${encodeURIComponent(login.next)}`;
	if (!login.ok) redirect(303, back(login.error));
	let session: string;
	try {
		const who = await discord.user(login.code, `${config.origin ?? url.origin}${CALLBACK}`, login.verifier);
		if (locals.user !== null) await accounts.endSession(locals.user.session);
		session = await accounts.signIn(who, locals.lang);
	} catch (error) {
		console.error('A Discord login failed:', String(error));
		redirect(303, back('failed'));
	}
	cookies.set(SESSION, session, cookieOptions(config.origin, WEB_LIFE_SECONDS));
	redirect(303, login.next);
};
