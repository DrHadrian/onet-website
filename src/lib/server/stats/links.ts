/** Links from `/profile link` in the game: the proof that a Minecraft account belongs to someone. They work once, for a few minutes. */
import type { Db } from '../core/db.ts';
import { MAX_SKEW, readLinkToken, type Keys, type LinkToken } from './signing.ts';
import type { Store } from './store.ts';

/** The plugin's links live for five minutes; one that claims more than this isn't ours. */
const LONGEST = 3_600_000;

export type LinkProblem = 'invalid' | 'expired' | 'used';
export type LinkRead = { ok: true; uuid: string; name: string } | { ok: false; reason: LinkProblem };
/** `from`: the person who had the account before, if it was someone else. */
export type LinkUse = { ok: true; uuid: string; name: string; from: string | null } | { ok: false; reason: LinkProblem };

export class Links {
	private readonly store: Store;
	private readonly keys: Keys | null;
	constructor(store: Store, keys: Keys | null) { this.store = store; this.keys = keys; }

	private async check(db: Db, token: string, now: number): Promise<{ ok: true; link: LinkToken } | { ok: false; reason: LinkProblem }> {
		const link = this.keys === null ? null : readLinkToken(this.keys, token);
		if (link === null || link.issued > now + MAX_SKEW || link.expires - link.issued > LONGEST) return { ok: false, reason: 'invalid' };
		if (link.expires < now) return { ok: false, reason: 'expired' };
		const revoked = await this.store.revokedAt(db, link.uuid);
		if (revoked !== null && link.issued <= revoked) return { ok: false, reason: 'invalid' };
		return await this.store.nonceUsed(db, nonce(link)) ? { ok: false, reason: 'used' } : { ok: true, link };
	}

	async read(token: string, now: number): Promise<LinkRead> {
		const checked = await this.check(this.store.core.db, token, now);
		return checked.ok ? { ok: true, uuid: checked.link.uuid, name: checked.link.name } : checked;
	}

	async use(token: string, userId: string, now: number): Promise<LinkUse> {
		const { core } = this.store;
		return core.db.tx(async (db): Promise<LinkUse> => {
			const checked = await this.check(db, token, now);
			if (!checked.ok) return checked;
			const { uuid, name, expires } = checked.link;
			if (!await this.store.useNonce(db, nonce(checked.link), expires + MAX_SKEW)) return { ok: false, reason: 'used' };
			// What someone else left waiting, or an unlinking the server hasn't heard of, must not hit the new connection.
			if (await core.players.owner(uuid, db) !== userId) await this.store.dropChanges(db, uuid);
			return { ok: true, uuid, name, ...await core.players.connect(db, userId, { uuid, name }) };
		});
	}
}

/** Links and requests share a table; the start keeps them apart. */
const nonce = (link: LinkToken): string => `l:${link.nonce}`;
