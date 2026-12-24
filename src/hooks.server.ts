import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { WEB_LIFE_SECONDS } from '#lib/server/core/accounts.ts';
import { readConfig } from '#lib/server/core/config.ts';
import { cookieOptions, headers, ownProof, readPrefs, sameSite } from '#lib/server/core/requests.ts';
import { findable } from '#lib/server/search.ts';
import { closeOnShutdown, site } from '#lib/server/site.ts';
import { SESSION } from '#lib/server/web.ts';

const config = readConfig(process.env);

/** Messages and deletions must also run when nobody opens a page, so the work starts with the process. */
export const init: ServerInit = async () => {
	closeOnShutdown();
	if (config.discord === null) console.warn('DISCORD_CLIENT_ID is not set: nobody can log in.');
	else if (config.owners.length === 0) console.warn('OWNER_IDS is not set: nobody can change the settings.');
	await site(config).catch(() => undefined); // said in the log; tried again with the next request
};

export const handle: Handle = async ({ event, resolve }) => {
	const tokens = ownProof(event.url.pathname);
	if (!tokens && !sameSite(event.request, config.origin)) {
		return new Response('Requests from other sites are not allowed', { status: 403, headers: { 'content-type': 'text/plain' } });
	}
	const { lang, mode, unit } = readPrefs(event.cookies, event.request.headers.get('accept-language'));
	const open = await site(config).catch(() => null);
	Object.assign(event.locals, { config, lang, mode, unit, site: open, user: null });
	const cookie = tokens ? undefined : event.cookies.get(SESSION);
	if (cookie !== undefined && open !== null) {
		const user = await open.core.accounts.session(cookie, 'web').catch((error: unknown) => { console.error('Could not read a login:', error); return undefined; });
		if (user === null) event.cookies.delete(SESSION, { path: '/' });
		else if (user !== undefined) {
			event.locals.user = { ...user, lang };
			if (user.renewed) event.cookies.set(SESSION, cookie, cookieOptions(config.origin, WEB_LIFE_SECONDS));
		}
	}
	const response = await resolve(event, { transformPageChunk: ({ html }) => html.replace('%lang%', lang).replace('%mode%', mode === null ? '' : ` data-mode="${mode}"`) });
	const personal = event.locals.user !== null || tokens;
	for (const [name, value] of Object.entries({ ...headers(config.origin), ...(personal ? { 'Cache-Control': 'private, no-store' } : {}), ...(findable(event.url.pathname) ? {} : { 'X-Robots-Tag': 'noindex' }) })) {
		if (response.headers.has(name)) continue;
		try { response.headers.set(name, value); } catch { /* some answers have fixed headers */ }
	}
	return response;
};

/** Our own errors (error(404, …)) are safe to show; anything else is logged and shown as "generic". */
export const handleError: HandleServerError = ({ kind, error }) => {
	if (kind === 'unknown') {
		console.error('The website failed:', error);
		return { message: 'generic' };
	}
};
