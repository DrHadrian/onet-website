import type { RequestHandler } from '@sveltejs/kit';
import { FOUND } from '#lib/server/search.ts';

export const GET: RequestHandler = ({ locals, url }) => {
	const pages = FOUND.map((path) => `<url><loc>${(locals.config.origin ?? url.origin) + path}</loc></url>`).join('');
	return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages}</urlset>`, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
};
