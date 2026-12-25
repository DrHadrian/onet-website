/** The area "applications": forms, applying, review, second accounts, the staff app and the whitelist. The only file others may use. */
import type { User } from '../core/accounts.ts';
import type { Env } from '../core/config.ts';
import type { Area, Core, Health } from '../core/core.ts';
import { migrate } from '../core/schema.ts';
import { Blocks } from './blocks.ts';
import { readApplyConfig, type ApplyConfig } from './config.ts';
import { Firebase, type Push } from './firebase.ts';
import { Forms } from './forms.ts';
import { Keeping } from './keeping.ts';
import { Names } from './names.ts';
import { Phones } from './phones.ts';
import { Pictures } from './pictures.ts';
import { Pushes } from './pushes.ts';
import { Results } from './results.ts';
import { Review } from './review.ts';
import { Sending } from './sending.ts';
import { AREA, schema, tables, type Tables } from './tables.ts';
import { Whitelist, type AccountRequest } from './whitelist.ts';

export type { ShownAnswer } from './answers.ts';
export type { Push } from './firebase.ts';
export type { Form } from './forms.ts';
export type { PushPrefs } from './phones.ts';
export { UNDO, type Detail, type ListItem } from './review.ts';
export type { OwnApplication, Standing } from './sending.ts';
export type { Status } from './tables.ts';
export type { AccountRequest, RequestStatus, StaffRequest } from './whitelist.ts';

export class Applications implements Area {
	readonly name = 'applications';
	readonly config: ApplyConfig;
	readonly t: Tables;
	readonly forms: Forms;
	readonly pictures: Pictures;
	readonly blocks: Blocks;
	readonly sending: Sending;
	readonly review: Review;
	readonly whitelist: Whitelist;
	readonly phones: Phones;
	private readonly core: Core;
	private readonly push: Push | null;
	private readonly pushes: Pushes;
	private readonly keeping: Keeping;

	private constructor(core: Core, config: ApplyConfig, push: Push | null) {
		const t = tables(core.config.database.prefix);
		this.core = core;
		this.config = config;
		this.t = t;
		this.push = push;
		this.forms = new Forms(core, t);
		this.pictures = new Pictures(core, t);
		this.blocks = new Blocks(core, t);
		this.sending = new Sending(core, t, { pictures: this.pictures, names: new Names(core, t), blocks: this.blocks });
		this.review = new Review(core, t, this.forms);
		new Results(core, t, this.forms); // only does jobs
		this.whitelist = new Whitelist(core, t, this.forms, this.blocks);
		this.phones = new Phones(core, t);
		this.pushes = new Pushes(core, t, this.review, push);
		this.keeping = new Keeping(core, t, this);
	}

	/** `push` replaces Firebase in tests. */
	static async open(core: Core, env: Env, push?: Push): Promise<Applications> {
		const config = readApplyConfig(env);
		await migrate(core.db, core.config.database.prefix, AREA, schema, tables(core.config.database.prefix));
		const area = new Applications(core, config, push ?? (config.firebase === null ? null : new Firebase(config.firebase.credentials)));
		await area.forms.start();
		return area;
	}

	// ---------------------------------------------------------------- second accounts, for My account

	/** Asks for another Minecraft account. Refused: `forbidden` (not accepted), `blocked`, `invalid` (no such name), `unreachable` (Mojang), `active` (on the list or asked for), `too-many`. */
	requestAccount(user: User, name: string): Promise<AccountRequest> { return this.whitelist.request(user, name); }
	requestsOf(userId: string): Promise<AccountRequest[]> { return this.whitelist.requestsOf(userId); }
	cancelRequest(user: User, id: string): Promise<void> { return this.whitelist.cancel(user, id); }

	// ---------------------------------------------------------------- the staff app

	/** What the app needs for notifications; null while they are off or the account file can't be read. */
	async pushConfig(): Promise<{ projectId: string; apiKey: string; appId: string; senderId: string } | null> {
		const { firebase } = this.config;
		if (firebase === null || !(this.push instanceof Firebase)) return null;
		const { apiKey, appId, senderId } = firebase;
		return this.push.project().then((projectId) => ({ projectId, apiKey, appId, senderId }), () => null);
	}
	remind(): Promise<void> { return this.pushes.remind(); }

	// ---------------------------------------------------------------- what the core asks of an area

	exportOf(userId: string): Promise<object> { return this.keeping.exportOf(userId); }
	forget(userId: string): Promise<void> { return this.keeping.forget(userId); }
	needs(userId: string): Promise<boolean> { return this.keeping.needs(userId); }
	sessionEnded(key: string): Promise<void> { return this.phones.forgetDevice(key); }
	tidy(): Promise<void> { return this.keeping.tidy(); }

	/** Staff who review see the heads of people who applied or asked for an account. */
	async showsHead(uuid: string, visitor: User | null): Promise<boolean> {
		if (visitor === null || !visitor.rights.includes('view')) return false;
		for (const table of [this.t.applications, this.t.accounts]) if (await this.core.db.get(`SELECT id FROM ${table} WHERE mc_uuid = ? LIMIT 1`, [uuid]) !== undefined) return true;
		return false;
	}

	async health(): Promise<Health[]> {
		const { firebase, networkToken, invite } = this.config;
		return [
			{ name: 'push', state: firebase === null ? 'off' : await this.pushConfig() === null ? 'bad' : 'ok' },
			{ name: 'whitelist', state: networkToken === null ? 'off' : 'ok' }, { name: 'invite', state: invite === null ? 'off' : 'ok' }
		];
	}
}
