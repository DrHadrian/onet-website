import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { localPath } from '#lib/server/core/requests.ts';

const ERRORS = ['failed', 'cancelled', 'many', 'down'] as const;

export const load: PageServerLoad = ({ locals, url }) => {
	const wanted = url.searchParams.get('next');
	const next = localPath(wanted ?? '/me');
	const given = url.searchParams.get('error');
	const error = ERRORS.find((e) => e === given) ?? null;
	const known = locals.user !== null && error === null;
	// Without `next`, this may be a link from the game: only the browser sees the part behind the #, so it needs this page.
	if (known && wanted !== null) redirect(303, next);
	return { next, error, known, connecting: next === '/me/connect', possible: locals.config.discord !== null && locals.site !== null };
};
