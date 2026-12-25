/**
 * The stats: what the oStats plugin publishes, as pages, and the game settings of connected Minecraft accounts.
 * The rest of the website uses only this file.
 */
import type { User } from '../core/accounts.ts';
import { Env } from '../core/config.ts';
import type { Area, Core, Health } from '../core/core.ts';
import { Changes, online, type AccountState } from './changes.ts';
import { readStatsConfig } from './config.ts';
import { View, type Data } from './data.ts';
import { Door, type Endpoint } from './endpoint.ts';
import { Links, type LinkRead, type LinkUse } from './links.ts';
import { keys } from './signing.ts';
import { Store } from './store.ts';

export type { AccountState } from './changes.ts';
export type { Data } from './data.ts';
export { ENDPOINTS } from './endpoint.ts';
export { icons } from './icons.ts';
export type { LinkProblem, LinkRead, LinkUse } from './links.ts';
export * as pages from './pages.ts';
export type { Profile } from './pages.ts';

/** How long a connected account may wait for the server to send its settings. */
const GRACE = 15 * 60_000;

export class Stats implements Area {
	readonly name = 'stats';
	private readonly core: Core;
	private readonly store: Store;
	private readonly view: View;
	private readonly changes: Changes;
	private readonly links: Links;
	/** What the plugin talks to; null without OSTATS_SECRET. */
	private readonly door: Door | null;

	private constructor(store: Store, secret: string | null) {
		const derived = secret === null ? null : keys(secret);
		this.core = store.core;
		this.store = store;
		this.view = new View(store);
		this.changes = new Changes(store, this.view);
		this.links = new Links(store, derived);
		this.door = derived === null ? null : new Door(store, derived);
	}

	static async open(core: Core, env: Env): Promise<Stats> {
		const { secret } = readStatsConfig(env);
		if (secret === null) console.warn('OSTATS_SECRET is not set: the game server can\'t send stats.');
		return new Stats(await Store.open(core), secret);
	}

	/** Everything public, for `pages`. */
	data(): Promise<Data> { return this.view.data(); }

	/** A request of the oStats plugin. `client`: the address it came from, for the limit on refused ones. */
	async serve(endpoint: Endpoint, request: Request, client: () => string): Promise<Response> {
		// Without the secret there is nothing to sign with. The plugin shows the status.
		if (this.door === null) return Response.json({ error: 'OSTATS_SECRET is not set on the website' }, { status: 503, headers: { 'cache-control': 'no-store' } });
		return this.door.serve(endpoint, request, client, this.core.now());
	}

	// ---------------------------------------------------------------- for "My account"

	/** Whose account a link from the game is for, without using it up. */
	readLink(token: string, now = this.core.now()): Promise<LinkRead> { return this.links.read(token, now); }
	/** Uses a link up and connects its account with this person. */
	useLink(token: string, userId: string, now = this.core.now()): Promise<LinkUse> { return this.links.use(token, userId, now); }
	/** The settings of an account. The caller shows them only to the person it is connected with (`core.players.of`). */
	account(uuid: string): Promise<AccountState> { return this.changes.account(uuid, this.core.now()); }
	/** Refused with `forbidden` (not their account), `invalid` (no such setting or choice, locked, or not arrived yet) or `too-many`. */
	change(userId: string, uuid: string, setting: string, value: string): Promise<void> { return this.changes.change(userId, uuid, setting, value, this.core.now()); }
	/** Refused with `forbidden` when it isn't their account. */
	unlink(userId: string, uuid: string): Promise<void> { return this.changes.unlink(userId, uuid, this.core.now()); }

	// ---------------------------------------------------------------- for the core

	async exportOf(userId: string): Promise<unknown> {
		const { boards, players } = await this.data();
		return Promise.all((await this.core.players.of(userId)).map(async ({ uuid }) => ({
			uuid,
			settings: (await this.changes.document(uuid))?.settings ?? null,
			waitingChanges: (await this.store.changesOf(this.core.db, uuid, this.core.now())).map(({ type, setting, value, created, status }) => ({ type, setting, value, status, made: new Date(created).toISOString() })),
			profile: players.find((p) => p.uuid === uuid) ?? null,
			places: Object.entries(boards).flatMap(([stat, periods]) => Object.entries(periods).flatMap(([period, places]) => places.filter((p) => p.uuid === uuid).map(({ rank, value }) => ({ stat, period, rank, value }))))
		})));
	}

	/** The server is told, so it stops sending the private documents. The published stats stay: they come from the game, whatever this website knows. */
	async forget(userId: string): Promise<void> {
		for (const { uuid } of await this.core.players.of(userId)) await this.unlink(userId, uuid);
	}

	async tidy(): Promise<void> {
		await this.store.tidy(this.core.db, this.core.now());
		if (this.door === null) return; // no account can arrive, so waiting for one says nothing
		await this.core.db.tx(async (db) => {
			const waiting = await this.core.players.connectedBefore(this.core.now() - GRACE, db);
			const published = await this.store.publishedAccounts(db, waiting);
			for (const uuid of waiting) if (!published.has(uuid)) await this.core.players.disconnect(db, uuid);
		});
	}

	/** The game server is there when it asked for changes in the last two minutes. */
	async health(): Promise<Health[]> {
		return [{ name: 'stats', state: this.door === null ? 'off' : online(await this.store.meta(this.core.db), this.core.now()) ? 'ok' : 'bad' }];
	}

	async showsHead(uuid: string, _visitor: User | null): Promise<boolean> { return (await this.data()).heads.has(uuid); }
	/** Whole skins only for public profiles. */
	async showsBody(uuid: string): Promise<boolean> { return (await this.data()).profiles.has(uuid); }
}
