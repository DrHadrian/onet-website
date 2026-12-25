import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, url }) => {
	const { user, site } = locals;
	// A page that fails here would have no frame at all, so a hiccup only costs the head in the header.
	const first = user === null || site === null ? undefined : (await site.core.players.of(user.id).catch(() => []))[0];
	return { lang: locals.lang, mode: locals.mode, timeZone: locals.config.timeZone, origin: locals.config.origin ?? url.origin, me: user === null ? null : { head: first === undefined ? null : `/heads/${first.uuid}/48`, rights: user.rights } };
};
