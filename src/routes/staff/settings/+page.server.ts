import { error, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { RIGHTS, type User } from '#lib/server/core/accounts.ts';
import type { Core } from '#lib/server/core/core.ts';
import { area, orFail, ready, staff, text } from '#lib/server/web.ts';

/** What only people with the right "settings" see. */
async function everything(core: Core, user: User) {
	const [roles, rights, phones, history, health] = await Promise.all([
		core.discord.bot ? core.discord.guildRoles().catch(() => null) : null, core.accounts.roleRights(), core.accounts.phones(user), core.history(user), core.health(user)
	]);
	// A role deleted on Discord keeps its entry: only owners may take "settings" away, so dropping it would refuse everyone else's changes.
	const gone = roles === null ? [] : Object.entries(rights).filter(([id]) => !roles.some((role) => role.id === id));
	return { roles, rights, gone, phones, history, health, owner: core.config.owners.includes(user.id) };
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = staff(locals, url, 'view');
	const [full, decides] = [user.rights.includes('settings'), user.rights.includes('decide')];
	if (!full && !decides) error(403, 'forbidden');
	// The settings have to open especially when an area is off.
	const { core, broken, applications: area } = ready(locals);
	return {
		saved: url.searchParams.has('saved'), all: RIGHTS, broken: Object.keys(broken), appUrl: area?.config.appUrl ?? null,
		full: full ? await everything(core, user) : null, blocks: decides ? await area?.blocks.list(user) ?? null : null
	};
};

/** Every button: do it, then back here with "Saved". */
const action = (right: 'settings' | 'decide', work: (locals: App.Locals, user: User, form: FormData) => Promise<unknown>) => async ({ request, locals, url }: RequestEvent) => {
	const user = staff(locals, url, right);
	const form = await request.formData();
	const result = await orFail(() => work(locals, user, form));
	if (!result.ok) return result.failure;
	redirect(303, '/staff/settings?saved');
};

export const actions: Actions = {
	roles: action('settings', (locals, user, form) => ready(locals).core.accounts.setRoleRights(user, Object.fromEntries(form.getAll('role').map(String).map((role) => [role, RIGHTS.filter((right) => form.get(`${role}.${right}`) === 'on')])))),
	phone: action('settings', (locals, user, form) => ready(locals).core.accounts.endPhone(user, text(form, 'key', 64))),
	unblock: action('decide', (locals, user, form) => area(locals, 'applications').blocks.unblock(user, text(form, 'id', 22)))
};
