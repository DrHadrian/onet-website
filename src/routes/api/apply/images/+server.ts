import type { RequestHandler } from './$types';
import { Refused } from '#lib/server/core/errors.ts';
import { MAX_UPLOAD } from '#lib/server/core/images.ts';
import { RateLimit } from '#lib/server/core/ratelimit.ts';
import { readBody } from '#lib/server/core/requests.ts';
import { area } from '#lib/server/web.ts';

const uploads = new RateLimit(30, 10 * 60_000);
const no = (status: number, error: string) => Response.json({ error }, { status });

/** One picture for a question of a form (`?form=…&field=…`), as the plain body. */
export const POST: RequestHandler = async ({ request, url, locals }) => {
	const { forms, sending } = area(locals, 'applications');
	const user = locals.user;
	if (user === null) return no(401, 'login');
	if (!uploads.hit(user.id, Date.now())) return no(429, 'too-many');
	const data = await readBody(request, MAX_UPLOAD);
	if (data === null) return no(413, 'picture');
	try {
		const form = await forms.get('slug', url.searchParams.get('form') ?? '');
		return Response.json({ id: await sending.addPicture(user.id, form, url.searchParams.get('field') ?? '', data) });
	} catch (error) {
		if (error instanceof Refused) return no(400, error.code);
		throw error;
	}
};
