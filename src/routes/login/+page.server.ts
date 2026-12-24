import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { localPath } from '#lib/server/core/requests.ts';

const ERRORS = ['failed', 'cancelled', 'many', 'down'] as const;

export const load: PageServerLoad = ({ locals, url }) => {
	const next = localPath(url.searchParams.get('next') ?? '/me');
	const given = url.searchParams.get('error');
	const error = ERRORS.find((e) => e === given) ?? null;
	if (locals.user !== null && error === null) redirect(303, next);
	return { next, error, possible: locals.config.discord !== null && locals.site !== null };
};
