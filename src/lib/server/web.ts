/** Small helpers for the pages and their actions. */
import { error, fail, redirect } from '@sveltejs/kit';
import type { Right, User } from './core/accounts.ts';
import { Refused } from './core/errors.ts';
import type { Content, Published } from './content/index.ts';
import { published, type Site } from './site.ts';

export const SESSION = 'onet_session';

/** The site, or the page "try again in a moment" while the database is away. */
export function ready(locals: App.Locals): Site {
	if (locals.site === null) error(503, 'generic');
	return locals.site;
}

/** An area, or the same page while it is off. */
export function area<Name extends 'stats' | 'applications' | 'content'>(locals: App.Locals, name: Name): NonNullable<Site[Name]> {
	return ready(locals)[name] ?? error(503, 'generic');
}

export function signedIn(locals: App.Locals, url: URL): User {
	ready(locals);
	if (locals.user === null) redirect(303, `/login?next=${encodeURIComponent(url.pathname + url.search)}`);
	return locals.user;
}

export function staff(locals: App.Locals, url: URL, right: Right): User {
	const user = signedIn(locals, url);
	if (!user.rights.includes(right)) error(403, 'forbidden');
	return user;
}

/** Runs a load that may be refused; a refusal becomes the matching error page. */
export async function orError<T>(work: Promise<T>): Promise<T> {
	try {
		return await work;
	} catch (e) {
		if (e instanceof Refused) error(e.code === 'forbidden' ? 403 : 404, e.code);
		throw e;
	}
}

/** Runs an action; a refusal goes back to the form that sent it. */
export async function orFail<T>(work: () => Promise<T>) {
	try {
		return { ok: true as const, value: await work() };
	} catch (e) {
		if (e instanceof Refused) return { ok: false as const, failure: fail(e.code === 'forbidden' ? 403 : 400, { refused: e.code as string, detail: e.detail }) };
		throw e;
	}
}

/** A text field of a form, never longer than `max`. */
export function text(form: FormData, name: string, max = 5000): string {
	const value = form.get(name);
	return typeof value === 'string' ? value.slice(0, max) : '';
}

/** The texts for a page. `?preview` adds the unsaved changes of whoever may edit them. */
export async function contentFor(locals: App.Locals, url: URL): Promise<{ preview: boolean; content: Published }> {
	const preview = url.searchParams.has('preview') && locals.user !== null && locals.user.rights.includes('content');
	return { preview, content: await published(locals.site, locals.config, preview ? locals.user : null) };
}

export function contentEditor(locals: App.Locals, url: URL): { user: User; content: Content } {
	const user = staff(locals, url, 'content');
	return { user, content: area(locals, 'content') };
}
