import type { RequestHandler } from '@sveltejs/kit';
import { Refused } from '#lib/server/core/errors.ts';
import { MAX_UPLOAD } from '#lib/server/core/images.ts';
import { RateLimit } from '#lib/server/core/ratelimit.ts';
import { readBody } from '#lib/server/core/requests.ts';
import { contentEditor } from '#lib/server/web.ts';

const uploads = new RateLimit(30, 10 * 60_000);

/** Uploads one picture for the content; the body is the file itself. */
export const POST: RequestHandler = async ({ request, locals, url }) => {
	const { user, content } = contentEditor(locals, url);
	if (!uploads.hit(user.id, Date.now())) return Response.json({ error: 'too-many' }, { status: 429 });
	const data = await readBody(request, MAX_UPLOAD);
	if (data === null) return Response.json({ error: 'picture' }, { status: 413 });
	try {
		return Response.json(await content.addPicture(user, data));
	} catch (error) {
		if (error instanceof Refused) return Response.json({ error: error.code }, { status: 400 });
		throw error;
	}
};
