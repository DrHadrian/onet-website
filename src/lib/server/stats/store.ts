/**
 * The tables of the stats:
 *
 * - documents: what the Minecraft server published (catalog, community goals, boards, public profiles, private
 *   accounts), as JSON, with the sync they belong to;
 * - meta: the confirmed and the pending sync, when the server last published and asked;
 * - nonces: of requests and links, so nothing can be used twice;
 * - changes: settings changes waiting for the server, and their results for a day;
 * - revocations: when a Minecraft account was last disconnected (older links stop working).
 *
 * Every method takes the Db to use, so it works inside a transaction too.
 */
import type { Core } from '../core/core.ts';
import type { Db, Row } from '../core/db.ts';
import { migrate, named, upsert, type Schema } from '../core/schema.ts';

const NAMES = ['meta', 'documents', 'nonces', 'changes', 'revocations'] as const;
type Name = (typeof NAMES)[number];
const DAY = 86_400_000;
/** Ids per statement. */
const CHUNK = 500;

const schema: Schema<Name> = {
	version: 1,
	tables: ({ id, big }) => ({
		meta: 'name VARCHAR(64) NOT NULL PRIMARY KEY, value VARCHAR(255) NOT NULL',
		documents: `kind VARCHAR(16) NOT NULL, id VARCHAR(64) NOT NULL, body ${big} NOT NULL, sync VARCHAR(32) NOT NULL, updated BIGINT NOT NULL, PRIMARY KEY (kind, id)`,
		nonces: 'nonce VARCHAR(40) NOT NULL PRIMARY KEY, expires BIGINT NOT NULL',
		changes: `id ${id}, uuid CHAR(36) NOT NULL, type VARCHAR(16) NOT NULL, setting VARCHAR(64) NULL, value VARCHAR(255) NULL, created BIGINT NOT NULL, status VARCHAR(16) NOT NULL, done BIGINT NULL`,
		revocations: 'uuid CHAR(36) NOT NULL PRIMARY KEY, at BIGINT NOT NULL'
	}),
	indexes: [['documents', 'sync'], ['nonces', 'expires'], ['changes', 'status, id'], ['changes', 'uuid']]
};

export const KINDS = ['catalog', 'community', 'board', 'player', 'account'] as const;
export type Kind = (typeof KINDS)[number];
export type MetaName = 'sync' | 'pending_sync' | 'revision' | 'last_publish' | 'last_poll' | 'plugin';

export interface Change {
	id: number;
	uuid: string;
	type: 'setting' | 'unlink';
	setting: string | null;
	value: string | null;
	created: number;
	status: 'pending' | 'applied' | 'rejected';
	done: number | null;
}

const holes = (list: unknown[]): string => list.map(() => '?').join(', ');
function* chunks<T>(list: T[]): Generator<T[]> {
	for (let i = 0; i < list.length; i += CHUNK) yield list.slice(i, i + CHUNK);
}
const change = (row: Row): Change => ({ ...(row as unknown as Change), id: Number(row.id), created: Number(row.created), done: row.done === null ? null : Number(row.done) });

export class Store {
	readonly core: Core;
	readonly t: Record<Name, string>;

	private constructor(core: Core) {
		this.core = core;
		this.t = named(core.config.database.prefix, 'stats', NAMES);
	}

	static async open(core: Core): Promise<Store> {
		const store = new Store(core);
		await migrate(core.db, core.config.database.prefix, 'stats', schema, store.t);
		return store;
	}

	// ---------------------------------------------------------------- meta

	async meta(db: Db): Promise<Partial<Record<MetaName, string>>> {
		return Object.fromEntries((await db.all<{ name: string; value: string }>(`SELECT name, value FROM ${this.t.meta}`)).map((m) => [m.name, m.value]));
	}

	async setMeta(db: Db, name: MetaName, value: string): Promise<void> {
		await db.run(upsert(db, this.t.meta, ['name', 'value'], ['name']), [name, value]);
	}

	async deleteMeta(db: Db, name: MetaName): Promise<void> {
		await db.run(`DELETE FROM ${this.t.meta} WHERE name = ?`, [name]);
	}

	// ---------------------------------------------------------------- documents

	async putDocument(db: Db, kind: Kind, id: string, body: string, sync: string, now: number): Promise<void> {
		await db.run(upsert(db, this.t.documents, ['kind', 'id', 'body', 'sync', 'updated'], ['kind', 'id']), [kind, id, body, sync, now]);
	}

	async deleteDocument(db: Db, kind: Kind, id: string): Promise<void> {
		await db.run(`DELETE FROM ${this.t.documents} WHERE kind = ? AND id = ?`, [kind, id]);
	}

	/** Marks documents as part of `sync`; returns how many of them exist. */
	async keepDocuments(db: Db, kind: Kind, ids: string[], sync: string): Promise<number> {
		let found = 0;
		for (const some of chunks(ids)) {
			await db.run(`UPDATE ${this.t.documents} SET sync = ? WHERE kind = ? AND id IN (${holes(some)})`, [sync, kind, ...some]);
			const row = await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${this.t.documents} WHERE kind = ? AND sync = ? AND id IN (${holes(some)})`, [kind, sync, ...some]);
			found += Number(row?.n ?? 0);
		}
		return found;
	}

	/** The ids of documents of `kind` that are not part of `sync`. */
	async staleIds(db: Db, kind: Kind, sync: string): Promise<string[]> {
		return (await db.all<{ id: string }>(`SELECT id FROM ${this.t.documents} WHERE kind = ? AND sync <> ?`, [kind, sync])).map((r) => r.id);
	}

	async deleteStale(db: Db, sync: string): Promise<void> {
		await db.run(`DELETE FROM ${this.t.documents} WHERE sync <> ?`, [sync]);
	}

	/** A document's JSON, or null. */
	async document(db: Db, kind: Kind, id: string): Promise<string | null> {
		return (await db.get<{ body: string }>(`SELECT body FROM ${this.t.documents} WHERE kind = ? AND id = ?`, [kind, id]))?.body ?? null;
	}

	/** Every document but the private accounts. */
	async publicDocuments(db: Db): Promise<{ kind: Kind; id: string; body: string }[]> {
		return db.all<{ kind: Kind; id: string; body: string }>(`SELECT kind, id, body FROM ${this.t.documents} WHERE kind <> 'account'`);
	}

	/** Which of these accounts the server has published. */
	async publishedAccounts(db: Db, uuids: string[]): Promise<Set<string>> {
		const found = new Set<string>();
		for (const some of chunks(uuids)) {
			for (const row of await db.all<{ id: string }>(`SELECT id FROM ${this.t.documents} WHERE kind = 'account' AND id IN (${holes(some)})`, some)) found.add(row.id);
		}
		return found;
	}

	// ---------------------------------------------------------------- nonces and revocations

	/** Records a nonce; false when it was used before. */
	async useNonce(db: Db, nonce: string, expires: number): Promise<boolean> {
		return (await db.run(`INSERT ${db.dialect === 'sqlite' ? 'OR IGNORE' : 'IGNORE'} INTO ${this.t.nonces} (nonce, expires) VALUES (?, ?)`, [nonce, expires])).changes === 1;
	}

	async nonceUsed(db: Db, nonce: string): Promise<boolean> {
		return await db.get(`SELECT nonce FROM ${this.t.nonces} WHERE nonce = ?`, [nonce]) !== undefined;
	}

	/** Links made for this account until `at` stop working. */
	async revoke(db: Db, uuid: string, at: number): Promise<void> {
		await db.run(upsert(db, this.t.revocations, ['uuid', 'at'], ['uuid']), [uuid, at]);
	}

	async revokedAt(db: Db, uuid: string): Promise<number | null> {
		const row = await db.get<{ at: number }>(`SELECT at FROM ${this.t.revocations} WHERE uuid = ?`, [uuid]);
		return row === undefined ? null : Number(row.at);
	}

	// ---------------------------------------------------------------- changes

	/** Queues a settings change; an older one for the same setting that is still waiting is replaced. */
	async queueSetting(db: Db, uuid: string, setting: string, value: string, now: number): Promise<void> {
		await db.run(`DELETE FROM ${this.t.changes} WHERE uuid = ? AND type = 'setting' AND setting = ? AND status = 'pending'`, [uuid, setting]);
		await db.run(`INSERT INTO ${this.t.changes} (uuid, type, setting, value, created, status) VALUES (?, 'setting', ?, ?, ?, 'pending')`, [uuid, setting, value, now]);
	}

	/** Queues the unlinking; whatever else waits for this account is dropped. */
	async queueUnlink(db: Db, uuid: string, now: number): Promise<void> {
		await this.dropChanges(db, uuid);
		await db.run(`INSERT INTO ${this.t.changes} (uuid, type, created, status) VALUES (?, 'unlink', ?, 'pending')`, [uuid, now]);
	}

	/** Forgets the account's changes, waiting and done. */
	async dropChanges(db: Db, uuid: string): Promise<void> {
		await db.run(`DELETE FROM ${this.t.changes} WHERE uuid = ?`, [uuid]);
	}

	/** Marks a change the server applied or rejected (only once). */
	async finishChange(db: Db, id: number, status: 'applied' | 'rejected', now: number): Promise<void> {
		await db.run(`UPDATE ${this.t.changes} SET status = ?, done = ? WHERE id = ? AND status = 'pending'`, [status, now, id]);
	}

	/** What waits for the server, oldest first. */
	async pendingChanges(db: Db, limit: number): Promise<Change[]> {
		return (await db.all(`SELECT * FROM ${this.t.changes} WHERE status = 'pending' ORDER BY id LIMIT ${Math.trunc(limit)}`)).map(change);
	}

	/** The account's waiting changes, then the results of the last day, newest first. */
	async changesOf(db: Db, uuid: string, now: number): Promise<Change[]> {
		return (await db.all(`SELECT * FROM ${this.t.changes} WHERE uuid = ? AND (status = 'pending' OR done >= ?) ORDER BY status = 'pending' DESC, id DESC LIMIT 50`, [uuid, now - DAY])).map(change);
	}

	// ---------------------------------------------------------------- tidying up

	async tidy(db: Db, now: number): Promise<void> {
		await db.run(`DELETE FROM ${this.t.nonces} WHERE expires < ?`, [now]);
		await db.run(`DELETE FROM ${this.t.changes} WHERE status <> 'pending' AND done < ?`, [now - DAY]);
		// Nobody picked these up for a week: the server is gone.
		await db.run(`DELETE FROM ${this.t.changes} WHERE status = 'pending' AND created < ?`, [now - 7 * DAY]);
		// Links live for an hour at most, so what was revoked before is over anyway.
		await db.run(`DELETE FROM ${this.t.revocations} WHERE at < ?`, [now - DAY]);
	}
}
