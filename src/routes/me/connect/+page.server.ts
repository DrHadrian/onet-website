/**
 * Connecting a Minecraft account with a link from the game. The login page takes the token out of the link and sends it
 * here; it waits in a cookie while the person logs in, and is used only when they say that the account is theirs.
 */
import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { cookieOptions } from '#lib/server/core/requests.ts';
import { area, ready, signedIn, text } from '#lib/server/web.ts';

const COOKIE = 'onet_link';
const PATH = '/me/connect';

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const user = signedIn(locals, url);
	const token = cookies.get(COOKIE);
	if (token === undefined) return { link: null };
	const link = await area(locals, 'stats').readLink(token);
	if (!link.ok) return { link };
	const owner = await ready(locals).core.players.owner(link.uuid);
	return { link: { ...link, owner: owner === null ? 'nobody' as const : owner === user.id ? 'you' as const : 'someone' as const } };
};

export const actions = {
	bring: async ({ request, locals, cookies }) => {
		const token = text(await request.formData(), 'token', 1025);
		if (/^[\w.-]{1,1024}$/.test(token)) cookies.set(COOKIE, token, { ...cookieOptions(locals.config.origin, 600), path: PATH });
		redirect(303, PATH);
	},
	connect: async ({ locals, url, cookies }) => {
		const user = signedIn(locals, url);
		const link = await area(locals, 'stats').useLink(cookies.get(COOKIE) ?? '', user.id);
		cookies.delete(COOKIE, { path: PATH });
		if (!link.ok) return fail(400, { reason: link.reason });
		redirect(303, `/me?connected=${link.uuid}`);
	},
	not: ({ cookies }) => {
		cookies.delete(COOKIE, { path: PATH });
		redirect(303, '/me');
	}
} satisfies Actions;
