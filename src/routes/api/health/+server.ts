import type { RequestHandler } from '@sveltejs/kit';

/** For the container's health check and the monitoring. Says which part is off, never why: that is in the log. */
export const GET: RequestHandler = async ({ locals }) => {
	const database = locals.site !== null && await locals.site.core.db.get('SELECT 1 AS ok').then(() => true, () => false);
	const body = { ok: database, database, broken: Object.keys(locals.site?.broken ?? {}) };
	return Response.json(body, { status: database ? 200 : 503, headers: { 'cache-control': 'no-store' } });
};
