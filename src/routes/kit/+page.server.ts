import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Every part of the kit on one page, for looking at colours and changes. Only in the demo. */
export const load: PageServerLoad = ({ locals }) => {
	if (!locals.config.demo) error(404, 'not-found');
};
