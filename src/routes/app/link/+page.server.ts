import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { area, orFail, signedIn } from '#lib/server/web.ts';

/** The app opens this page with its own state and challenge (PKCE); the code only works together with the app's secret. */
function read(url: URL) {
	const get = (name: string, max: number) => (url.searchParams.get(name) ?? '').slice(0, max);
	return { state: get('state', 64), challenge: get('challenge', 64), device: get('device', 60).replace(/[^\p{L}\p{N} ._()-]/gu, '').trim() || 'Android' };
}

export const load: PageServerLoad = ({ locals, url }) => {
	const user = signedIn(locals, url);
	const { state, challenge, device } = read(url);
	return { device, name: user.name, allowed: user.rights.includes('view'), valid: /^[A-Za-z0-9_-]{43}$/.test(challenge) && /^[A-Za-z0-9_-]{16,64}$/.test(state) };
};

export const actions = {
	default: async ({ locals, url }) => {
		const user = signedIn(locals, url);
		const { state, challenge } = read(url);
		if (!/^[A-Za-z0-9_-]{16,64}$/.test(state)) return fail(400, { refused: 'invalid', link: null });
		const result = await orFail(() => area(locals, 'applications').phones.code(user, challenge));
		if (!result.ok) return result.failure;
		return { link: `onetapply://linked?code=${result.value}&state=${state}`, refused: null };
	}
} satisfies Actions;
