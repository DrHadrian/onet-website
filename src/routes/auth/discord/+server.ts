import { redirect, type RequestHandler } from '@sveltejs/kit';
import { CALLBACK, LOGIN, LOGIN_SECONDS, start } from '#lib/server/core/login.ts';
import { RateLimit } from '#lib/server/core/ratelimit.ts';
import { cookieOptions, localPath } from '#lib/server/core/requests.ts';

const tries = new RateLimit(20, 60_000);

/** Starts the Discord login. A link rather than a form: the site's security policy lets forms only end on this site. */
export const GET: RequestHandler = ({ locals, cookies, url, request, getClientAddress }) => {
	const { config, site } = locals;
	const next = localPath(url.searchParams.get('next'));
	const back = (error: string) => redirect(303, `/login?error=${error}&next=${encodeURIComponent(next)}`);
	if (site === null || !site.core.discord.login) back('down');
	if (!tries.hit(getClientAddress(), Date.now())) back('many');
	// The login comes back to ORIGIN, and only finds its cookie if it started there (localhost and 127.0.0.1 are two
	// addresses). Only once, because a proxy may pass on another host name for good.
	if (config.origin !== null && request.headers.get('host') !== new URL(config.origin).host && !url.searchParams.has('moved')) {
		return new Response(null, { status: 303, headers: { location: `${config.origin}/auth/discord?moved&next=${encodeURIComponent(next)}`, 'cache-control': 'no-store' } });
	}
	const { cookie, state, challenge } = start(next);
	cookies.set(LOGIN, cookie, { ...cookieOptions(config.origin, LOGIN_SECONDS), path: '/auth' });
	return new Response(null, { status: 303, headers: { location: site!.core.discord.authorizeUrl(`${config.origin ?? url.origin}${CALLBACK}`, state, challenge), 'cache-control': 'no-store' } });
};
