import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { readConfig } from '#lib/server/core/config.ts';
import { headers, ownProof, readPrefs, sameSite } from '#lib/server/core/requests.ts';

const config = readConfig(process.env);

export const handle: Handle = async ({ event, resolve }) => {
	if (!ownProof(event.url.pathname) && !sameSite(event.request, config.origin)) {
		return new Response('Requests from other sites are not allowed', { status: 403, headers: { 'content-type': 'text/plain' } });
	}
	const { lang, mode } = readPrefs(event.cookies, event.request.headers.get('accept-language'));
	Object.assign(event.locals, { config, lang, mode });
	const response = await resolve(event, { transformPageChunk: ({ html }) => html.replace('%lang%', lang).replace('%mode%', mode === null ? '' : ` data-mode="${mode}"`) });
	for (const [name, value] of Object.entries(headers(config.origin))) {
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
