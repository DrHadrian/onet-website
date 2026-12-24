import type { RequestHandler } from './$types';
import { readAnswers } from '#lib/applications/form.ts';
import { Refused } from '#lib/server/core/errors.ts';
import { RateLimit } from '#lib/server/core/ratelimit.ts';
import { area } from '#lib/server/web.ts';

const saves = new RateLimit(120, 60_000);
const answer = (status: number) => new Response(null, { status });

/** Saves one page while the player types. Only questions of that page change. */
export const POST: RequestHandler = async ({ request, params, locals, url }) => {
	const { forms, sending } = area(locals, 'applications');
	const user = locals.user;
	if (user === null) return answer(401);
	if (!saves.hit(user.id, Date.now())) return answer(429);
	try {
		const form = await forms.get('slug', params.form);
		if ((await sending.standing(user.id, form)).state !== 'ok') return answer(409);
		const page = form.definition.pages[Number(url.searchParams.get('page') ?? 1) - 1];
		if (page === undefined) return answer(404);
		await sending.saveDraft(user.id, form, readAnswers(page.fields, await request.formData()));
		return answer(204);
	} catch (error) {
		if (error instanceof Refused) return answer(404);
		throw error;
	}
};
