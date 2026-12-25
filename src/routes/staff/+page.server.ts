import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import type { Applications } from '#lib/server/applications/index.ts';
import type { User } from '#lib/server/core/accounts.ts';
import { area, orError, orFail, ready, staff, text } from '#lib/server/web.ts';

const TABS = ['waiting', 'accepted', 'rejected', 'later'] as const;

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = staff(locals, url, 'view');
	const { forms, review, whitelist } = area(locals, 'applications');
	const get = (name: string) => url.searchParams.get(name) ?? '';
	const status = TABS.find((x) => x === get('status')) ?? 'waiting';
	const formId = get('form');
	const search = get('q').slice(0, 60);
	const list = await review.list(user, { status, formId, search, before: get('before') });
	const counts = await review.counts(user);
	const waiting = Object.entries(counts).filter(([id]) => formId === '' || id === formId).reduce((sum, [, n]) => sum + n, 0);
	const chosen = get('id');
	const id = chosen || list.items[0]?.id;
	const done = get('done');
	return {
		status, formId, search, before: get('before'), list, waiting, now: ready(locals).core.now(), chosen: chosen !== '',
		forms: (await forms.all()).map((f) => ({ id: f.id, title: f.definition.title })),
		decides: user.rights.includes('decide'), second: user.rights.includes('decide') ? await whitelist.requests(user) : { waiting: [], allowed: [] },
		// Someone else may have deleted it since the list was loaded; the list still opens then.
		open: id ? await review.detail(user, id).catch((e: unknown) => (chosen ? orError(Promise.reject(e)) : null)) : null,
		done: done ? await review.detail(user, done).catch(() => null) : null
	};
};

type Work = (area: Applications, user: User, id: string, form: FormData) => Promise<unknown>;
/** Every button: do it, then back to the same list, with this application (`stay`), the following one (`next`) or none in particular. */
const action = (work: Work, then: 'stay' | 'next' | 'list' = 'stay') => async ({ request, locals, url }: RequestEvent) => {
	const user = staff(locals, url, 'view');
	const form = await request.formData();
	const id = text(form, 'id', 36);
	const result = await orFail(() => work(area(locals, 'applications'), user, id, form));
	if (!result.ok) return result.failure;
	const query = new URLSearchParams();
	for (const name of ['status', 'form', 'q', 'before']) if (url.searchParams.get(name)) query.set(name, url.searchParams.get(name)!);
	if (then === 'next') query.set('done', id);
	else if (then === 'stay') query.set('id', id);
	redirect(303, `/staff${query.size > 0 ? `?${query}` : ''}`);
};

export const actions: Actions = {
	accept: action(({ review }, user, id) => review.vote(user, id, 'accept'), 'next'),
	reject: action(({ review }, user, id, form) => review.vote(user, id, 'reject', { reason: text(form, 'reason', 40), message: text(form, 'message'), note: text(form, 'note') }), 'next'),
	later: (event) => action(({ review }, user, id) => review.later(user, id, true), (event.url.searchParams.get('status') ?? 'waiting') === 'waiting' ? 'next' : 'stay')(event),
	notLater: action(({ review }, user, id) => review.later(user, id, false)),
	undo: action(({ review }, user, id) => review.undo(user, id)),
	reopen: action(({ review }, user, id) => review.reopen(user, id)),
	comment: action(({ review }, user, id, form) => review.comment(user, id, text(form, 'text'))),
	uncomment: action(({ review }, user, _id, form) => review.deleteComment(user, Number(form.get('comment')) || 0)),
	block: action(({ blocks }, user, id) => blocks.block(user, id)),
	allow: action(({ review }, user, id) => review.allowAgain(user, id)),
	allowAccount: action(({ whitelist }, user, id) => whitelist.decide(user, id, true), 'list'),
	refuseAccount: action(({ whitelist }, user, id) => whitelist.decide(user, id, false), 'list'),
	takeAccount: action(({ whitelist }, user, id) => whitelist.takeBack(user, id), 'list')
};
