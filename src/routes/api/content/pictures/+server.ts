import type { RequestHandler } from '@sveltejs/kit';
import { Refused } from '#lib/server/core/errors.ts';
import { MAX_UPLOAD } from '#lib/server/core/images.ts';
import { contentEditor } from '#lib/server/web.ts';

/** Uploads one picture for the content; the body is the file itself. */
export const POST: RequestHandler = async ({ request, locals, url }) => {
	const { user, content } = contentEditor(locals, url);
	if (Number(request.headers.get('content-length') ?? 0) > MAX_UPLOAD) return Response.json({ error: 'picture' }, { status: 413 });
	try {
		return Response.json(await content.addPicture(user, new Uint8Array(await request.arrayBuffer())));
	} catch (error) {
		if (error instanceof Refused) return Response.json({ error: error.code }, { status: 400 });
		throw error;
	}
};
