/** The API of the staff app. Every request needs the app's own token; see docs/api.md. */
import type { RequestHandler } from './$types';
import type { Applications, Status } from '#lib/server/applications/index.ts';
import type { User } from '#lib/server/core/accounts.ts';
import { Refused, type Code } from '#lib/server/core/errors.ts';
import { imageResponse, parseUuid, skins, upstreamUrl } from '#lib/server/core/heads.ts';
import { RateLimit } from '#lib/server/core/ratelimit.ts';

const logins = new RateLimit(20, 60_000);
const requests = new RateLimit(300, 60_000);
const STATUS: Partial<Record<Code, number>> = { forbidden: 403, 'not-found': 404, decided: 409, 'too-late': 409, newer: 409, conflict: 409, own: 409 };
const no = (status: number, error: string) => Response.json({ error }, { status });

const handler: RequestHandler = async ({ request, params, locals, url, getClientAddress }) => {
	const site = locals.site;
	if (site === null || site.applications === null) return no(503, 'generic');
	const { accounts } = site.core;
	const area = site.applications;
	const { review, phones } = area;
	const path = params.path.split('/');
	const call = `${request.method} ${path[0]}`;
	const body = async (): Promise<Record<string, unknown>> => {
		if (Number(request.headers.get('content-length') ?? 0) > 32_768) throw new Refused('invalid');
		const json: unknown = await request.json().catch(() => null);
		if (typeof json !== 'object' || json === null || Array.isArray(json)) throw new Refused('invalid');
		return json as Record<string, unknown>;
	};
	const str = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 4000) : '');
	try {
		if (call === 'POST token' && path.length === 1) {
			if (!logins.hit(getClientAddress(), Date.now())) return no(429, 'too-many');
			const b = await body();
			const token = await phones.signIn(str(b.code), str(b.verifier), str(b.device) || 'Android');
			return token === null ? no(401, 'login') : Response.json({ token });
		}
		const user = await accounts.session(/^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '', 'app');
		if (user === null) return no(401, 'login');
		if (!requests.hit(user.session, Date.now())) return no(429, 'too-many');
		if (path.length === 1) {
			switch (call) {
				case 'GET me': return Response.json(await me(area, user, locals.config.origin));
				case 'DELETE session': await accounts.endSession(user.session); return new Response(null, { status: 204 });
				case 'PUT device': {
					const b = await body();
					return Response.json({ prefs: await phones.setDevice(user, b.token === null ? null : typeof b.token === 'string' ? b.token : undefined, b.prefs) });
				}
				case 'GET stack': {
					const { total, ids } = await review.stack(user, url.searchParams.get('form'), 5);
					return Response.json({ total, items: await Promise.all(ids.map((id) => review.detail(user, id))) });
				}
				case 'GET applications': {
					const status = url.searchParams.get('status') ?? 'waiting';
					if (!['waiting', 'accepted', 'rejected', 'later'].includes(status)) throw new Refused('invalid');
					return Response.json(await review.list(user, { status: status as Status | 'later', formId: url.searchParams.get('form'), search: url.searchParams.get('q') ?? '', before: url.searchParams.get('before') }));
				}
			}
			return no(404, 'not-found');
		}
		if (path[0] === 'images' && request.method === 'GET' && path.length === 2) {
			return new Response(new Uint8Array(await area.pictures.read(user, path[1])), { headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=86400' } });
		}
		if (path[0] === 'heads' && request.method === 'GET' && path.length === 2) {
			const uuid = parseUuid(path[1]);
			return imageResponse(uuid !== null && await area.showsHead(uuid, user) ? await skins.get(upstreamUrl(locals.config.skins.head, uuid, 256)) : null, request, false);
		}
		if (path[0] === 'applications') {
			const id = path[1];
			if (path.length === 2 && request.method === 'GET') return Response.json(await review.detail(user, id));
			if (path.length === 3 && request.method === 'POST') {
				switch (path[2]) {
					case 'vote': {
						const b = await body();
						if (b.vote !== 'accept' && b.vote !== 'reject') throw new Refused('invalid');
						return Response.json(await review.vote(user, id, b.vote, { reason: str(b.reason), message: str(b.message), note: str(b.note) }));
					}
					case 'undo': await review.undo(user, id); break;
					case 'reopen': await review.reopen(user, id); break;
					case 'later': await review.later(user, id, (await body()).on !== false); break;
					case 'comments': await review.comment(user, id, str((await body()).text)); break;
					default: return no(404, 'not-found');
				}
				return Response.json(await review.detail(user, id));
			}
			if (path.length === 4 && path[2] === 'comments' && request.method === 'DELETE') {
				await review.deleteComment(user, Number(path[3]) || 0);
				return Response.json(await review.detail(user, id));
			}
		}
		return no(404, 'not-found');
	} catch (error) {
		if (error instanceof Refused) return no(STATUS[error.code] ?? 400, error.code);
		console.error('The app API failed:', error);
		return no(500, 'generic');
	}
};

async function me(area: Applications, user: User, website: string | null) {
	const counts = await area.review.counts(user);
	const { prefs, registered } = await area.phones.device(user);
	return {
		user: { id: user.id, name: user.name, rights: user.rights },
		forms: (await area.forms.all()).map((f) => ({ id: f.id, title: f.definition.title, open: f.open, waiting: counts[f.id] ?? 0 })),
		prefs, registered, push: await area.pushConfig(), website, download: area.config.appUrl, latestVersion: area.config.appVersion
	};
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const DELETE = handler;
