import type { PageServerLoad } from './$types';
import { contentFor } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { preview, content } = await contentFor(locals, url);
	return { preview, body: content.parts.privacy.body };
};
