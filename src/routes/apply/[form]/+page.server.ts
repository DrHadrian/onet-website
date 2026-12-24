import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { appliedRules, problems, readAnswers, type FormDefinition, type Problem } from '#lib/applications/form.ts';
import type { Text } from '#lib/lang.ts';
import { Refused } from '#lib/server/core/errors.ts';
import { RateLimit } from '#lib/server/core/ratelimit.ts';
import { area, orError, signedIn } from '#lib/server/web.ts';

const sends = new RateLimit(15, 60_000);

const pageNumber = (form: FormDefinition, value: unknown): number => Math.min(form.pages.length, Math.max(1, Math.trunc(Number(value ?? 1)) || 1));
/** The first page with one of these problems. */
const pageOf = (form: FormDefinition, found: Record<string, Problem>): number => form.pages.findIndex((p) => p.fields.some((f) => f.id in found)) + 1;

type Failed = 'problems' | 'stopped' | 'changed' | 'too-many' | 'not-member' | 'unreachable';
const no = (status: number, failed: Failed, more: { problems?: Record<string, Problem>; stop?: Text } = {}) => fail(status, { failed, problems: more.problems ?? {}, stop: more.stop ?? null });

export const load: PageServerLoad = async ({ params, locals, url }) => {
	const { forms, sending, config } = area(locals, 'applications');
	const form = await orError(forms.get('slug', params.form));
	const { title, intro, keepDays, reapplyDays } = form.definition;
	const about = { slug: form.slug, title, intro, version: form.version, keep: Math.max(keepDays.rejected, reapplyDays), invite: config.invite };
	if (locals.user === null) return { about, standing: { state: form.open ? 'login' as const : 'closed' as const }, fill: null };
	const standing = await sending.standing(locals.user.id, form);
	if (standing.state !== 'ok') return { about, standing, fill: null };
	const answers = await sending.draft(locals.user.id, form.id);
	const facts = await sending.facts(locals.user.id, form.id);
	// After sending found something on an earlier page, the problems are shown right away.
	const found = url.searchParams.has('check') ? problems(form.definition, answers, facts) : {};
	// How the team decides is nobody else's business.
	const asked = { ...form.definition, rules: [], reasons: [], roleId: '' };
	return { about, standing, fill: { form: asked, number: pageNumber(form.definition, url.searchParams.get('page')), answers, facts, found } };
};

export const actions = {
	default: async ({ request, params, locals, url }) => {
		const user = signedIn(locals, url);
		if (!sends.hit(user.id, Date.now())) return no(429, 'too-many');
		const { forms, sending } = area(locals, 'applications');
		const form = await orError(forms.get('slug', params.form));
		const { definition } = form;
		const here = `/apply/${form.slug}`;
		if ((await sending.standing(user.id, form)).state !== 'ok') redirect(303, here);

		const data = await request.formData();
		const number = pageNumber(definition, data.get('page'));
		const page = definition.pages[number - 1];
		const answers = await sending.saveDraft(user.id, form, readAnswers(page.fields, data));
		if (Number(data.get('version')) !== form.version) return no(409, 'changed');
		const go = data.get('go');
		if (go === 'back') redirect(303, `${here}?page=${Math.max(1, number - 1)}`);

		const facts = await sending.facts(user.id, form.id);
		const all = problems(definition, answers, facts);
		const onThisPage = Object.fromEntries(Object.entries(all).filter(([id]) => page.fields.some((f) => f.id === id)));
		if (Object.keys(onThisPage).length > 0) return no(400, 'problems', { problems: onThisPage });
		if (go !== 'send' && number < definition.pages.length) redirect(303, `${here}?page=${number + 1}`);
		if (Object.keys(all).length > 0) redirect(303, `${here}?page=${pageOf(definition, all)}&check`);
		const stop = appliedRules(definition, answers, facts, 'stop')[0];
		if (stop !== undefined) return no(400, 'stopped', { stop: stop.text });
		try {
			await sending.send(user, form);
		} catch (error) {
			if (!(error instanceof Refused)) throw error;
			if (error.code === 'not-member') return no(400, 'not-member');
			if (error.code === 'unreachable') return no(503, 'unreachable');
			if (error.code === 'invalid') {
				const found = error.detail as Record<string, Problem>;
				if (page.fields.some((f) => f.id in found)) return no(400, 'problems', { problems: found });
				// Only sending checks the Minecraft name with Mojang, so its own page has to be told.
				redirect(303, `${here}?page=${pageOf(definition, found)}&name`);
			}
			redirect(303, here);
		}
		redirect(303, '/me?sent');
	}
} satisfies Actions;
