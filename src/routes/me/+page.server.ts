import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import type { User } from '#lib/server/core/accounts.ts';
import type { Site } from '#lib/server/site.ts';
import { area, orFail, ready, SESSION, signedIn, text } from '#lib/server/web.ts';

/** Their Minecraft accounts: those they proved with a link from the game, and those the team knows from applications. */
async function minecraft({ core, applications }: Site, user: User) {
	const [connected, known] = [await core.players.of(user.id), await applications?.whitelist.of(user.id) ?? { main: [], requests: [] }];
	const all = new Map<string, { uuid: string; name: string }>([...known.requests, ...known.main, ...connected].map((p) => [p.uuid, { uuid: p.uuid, name: p.name }]));
	return {
		/** Only accepted people may ask for another one. */
		mayAsk: known.main.length > 0,
		accounts: [...all.values()].reverse().map((account) => {
			const request = known.requests.find((r) => r.uuid === account.uuid) ?? null;
			return { ...account, connected: connected.find((p) => p.uuid === account.uuid)?.linked ?? null, request, plays: known.main.some((p) => p.uuid === account.uuid) || (known.main.length > 0 && request?.status === 'allowed') };
		})
	};
}
export type MinecraftAccount = Awaited<ReturnType<typeof minecraft>>['accounts'][number];

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = signedIn(locals, url);
	const site = ready(locals);
	const { core, stats, applications } = site;
	return {
		name: user.name, sent: url.searchParams.has('sent'), connected: url.searchParams.get('connected'),
		minecraft: await minecraft(site, user), moved: await core.players.movedFrom(user.id),
		// While an area is off, its part of the page is missing, and nobody's data can be downloaded or deleted.
		complete: Object.keys(site.broken).length === 0,
		applications: await applications?.sending.mine(user.id) ?? null,
		settings: stats === null ? null : await Promise.all((await core.players.of(user.id)).map(async ({ uuid, name }) => ({ ...await stats.account(uuid), uuid, name })))
	};
};

/** Does something for the person, then shows the page at that part again; a refusal is shown there too. */
const act = (part: 'applications' | 'minecraft' | 'settings', work: (locals: App.Locals, user: User, form: FormData) => Promise<unknown>) => async ({ request, locals, url }: RequestEvent) => {
	const user = signedIn(locals, url);
	const form = await request.formData();
	const result = await orFail(() => work(locals, user, form));
	if (!result.ok) return fail(result.failure.status, { part, refused: result.failure.data.refused });
	redirect(303, `/me#${part}`);
};

export const actions = {
	withdraw: act('applications', (locals, user, form) => area(locals, 'applications').sending.withdraw(user, text(form, 'id', 36))),
	ask: act('minecraft', (locals, user, form) => area(locals, 'applications').whitelist.request(user, text(form, 'name', 16).trim())),
	giveUp: act('minecraft', (locals, user, form) => area(locals, 'applications').whitelist.cancel(user, text(form, 'id', 36))),
	disconnect: act('minecraft', (locals, user, form) => area(locals, 'stats').unlink(user.id, text(form, 'uuid', 36))),
	seen: act('minecraft', (locals, user, form) => ready(locals).core.players.seen(user.id, text(form, 'uuid', 36))),
	setting: act('settings', (locals, user, form) => area(locals, 'stats').change(user.id, text(form, 'uuid', 36), text(form, 'setting', 64), text(form, 'value', 255))),
	delete: async ({ request, locals, url, cookies }) => {
		const user = signedIn(locals, url);
		if ((await request.formData()).get('sure') !== 'yes') return fail(400, { part: 'data' as const, refused: 'unsure' });
		const result = await orFail(() => ready(locals).core.accounts.remove(user));
		if (!result.ok) return fail(503, { part: 'data' as const, refused: result.failure.data.refused });
		cookies.delete(SESSION, { path: '/' });
		redirect(303, '/');
	}
} satisfies Actions;
