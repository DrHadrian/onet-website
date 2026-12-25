import type { RequestHandler } from '@sveltejs/kit';

/** Pages that must not be found aren't listed here: a search engine has to open one to read that it isn't to be shown. */
export const GET: RequestHandler = ({ locals, url }) => new Response(`User-agent: *\nDisallow: /api/\n\nSitemap: ${locals.config.origin ?? url.origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
