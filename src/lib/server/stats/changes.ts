/**
 * The game settings of a connected Minecraft account. The website only queues a change; the server asks for the queue every
 * few seconds, checks each one again and applies it. The account document it publishes afterwards has the new value.
 */
import type { Account, SettingDefinition } from '../../stats/types.ts';
import { Refused } from '../core/errors.ts';
import { RateLimit } from '../core/ratelimit.ts';
import type { View } from './data.ts';
import type { Store } from './store.ts';

/** Changes an account may have waiting at once. */
const MAX_WAITING = 20;
/** The server asks every few seconds; after this long without it, it counts as offline. */
const OFFLINE_AFTER = 2 * 60_000;

export const online = (meta: { last_poll?: string }, now: number): boolean => meta.last_poll !== undefined && now - Number(meta.last_poll) < OFFLINE_AFTER;

export interface AccountState {
	/** Whether the server has sent the account. Right after connecting it takes a few seconds; until then nothing can be changed. */
	arrived: boolean;
	/** The name the server knows, null until the account has arrived. */
	name: string | null;
	/** The settings the server offers, with names in both languages. */
	definitions: SettingDefinition[];
	/** Setting to value, as the server applies it now. */
	current: Record<string, string>;
	/** Setting to the value that waits for the server. */
	waiting: Record<string, string>;
	/** The last change of the past day, if the server refused it. */
	refused: { setting: string; value: string } | null;
	/** Whether the server is there. If not, changes wait until it is back. */
	online: boolean;
}

export class Changes {
	private readonly store: Store;
	private readonly view: View;
	private readonly rate = new RateLimit(30, 60_000);
	constructor(store: Store, view: View) { this.store = store; this.view = view; }

	async account(uuid: string, now: number): Promise<AccountState> {
		const { db } = this.store.core;
		const [document, { catalog }, changes, meta] = [await this.document(uuid), await this.view.data(), await this.store.changesOf(db, uuid, now), await this.store.meta(db)];
		const settings = changes.filter((c) => c.type === 'setting').map((c) => ({ status: c.status, setting: c.setting!, value: c.value! }));
		const last = settings.find((c) => c.status !== 'pending');
		return {
			arrived: document !== null, name: document?.name ?? null, definitions: catalog.settings ?? [], current: document?.settings ?? {},
			waiting: Object.fromEntries(settings.filter((c) => c.status === 'pending').map((c) => [c.setting, c.value])),
			refused: last?.status === 'rejected' ? { setting: last.setting, value: last.value } : null,
			online: online(meta, now)
		};
	}

	/** The private document of an account, or null. */
	async document(uuid: string): Promise<Account | null> {
		const body = await this.store.document(this.store.core.db, 'account', uuid);
		return body === null ? null : JSON.parse(body) as Account;
	}

	async change(userId: string, uuid: string, setting: string, value: string, now: number): Promise<void> {
		const { core } = this.store;
		if (await core.players.owner(uuid) !== userId) throw new Refused('forbidden');
		if (!this.rate.hit(uuid, now)) throw new Refused('too-many');
		// The same checks as in the game.
		const definition = (await this.view.data()).catalog.settings?.find((s) => s.key === setting);
		if (definition === undefined || definition.locked || !definition.choices.includes(value) || await this.document(uuid) === null) throw new Refused('invalid');
		await core.db.tx(async (db) => {
			const waiting = (await this.store.changesOf(db, uuid, now)).filter((c) => c.status === 'pending');
			if (waiting.length >= MAX_WAITING) throw new Refused('too-many');
			await this.store.queueSetting(db, uuid, setting, value, now);
		});
	}

	/** Disconnects the account here at once and tells the server, which stops sending it. */
	async unlink(userId: string, uuid: string, now: number): Promise<void> {
		const { core } = this.store;
		await core.db.tx(async (db) => {
			if (await core.players.owner(uuid, db) !== userId) throw new Refused('forbidden');
			await this.store.queueUnlink(db, uuid, now);
			await core.players.disconnect(db, uuid);
			await this.store.revoke(db, uuid, now);
		});
	}
}
