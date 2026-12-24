/**
 * The two endpoints the Minecraft server talks to (after its signature was checked):
 *
 * - `publish`: documents to store (`put`), documents that are unchanged (`keep`, in a full sync) and
 *   documents to drop (`remove`). Phases: `update` against the confirmed sync, or a full sync
 *   (`full`, or `full-start`, `full-part`…, `full-end`) after which everything that wasn't part of
 *   it is dropped. A sync that doesn't match answers 409 `resync`; a kept document the website
 *   doesn't have answers 409 `resync` with `forget`, so the server sends everything in full.
 * - `poll`: confirms finished settings changes (`ack`) and hands out the waiting ones.
 *
 * Every write of one request happens in one transaction.
 */
import type { Db } from '../core/db.ts';
import { isUuid, NAME } from './signing.ts';
import { KINDS, type Kind, type Store } from './store.ts';

const PROTOCOL = 1;
const PHASES = new Set(['update', 'full', 'full-start', 'full-part', 'full-end']);
const SYNC = /^[0-9a-f]{32}$/;
const STAT = /^[a-z0-9._-]{1,64}$/;
const MAX_PUTS = 10_000;
const MAX_KEYS = 100_000;
const MAX_DOCUMENT = 2_000_000;
/** Changes handed out per poll. */
const POLL_LIMIT = 100;

export interface Answer {
	status: number;
	body: Record<string, unknown>;
}

function bad(error: string): Answer {
	return { status: 400, body: { error } };
}

function validId(kind: Kind, id: unknown): id is string {
	if (typeof id !== 'string') {
		return false;
	}
	switch (kind) {
		case 'catalog':
		case 'community':
			return id === 'main';
		case 'board':
			return STAT.test(id);
		case 'player':
		case 'account':
			return isUuid(id);
	}
}

function isKind(kind: unknown): kind is Kind {
	return typeof kind === 'string' && (KINDS as readonly string[]).includes(kind);
}

/** "kind:id" into its parts, or null when it isn't valid. */
function parseKey(key: unknown): { kind: Kind; id: string } | null {
	if (typeof key !== 'string') {
		return null;
	}
	const colon = key.indexOf(':');
	const kind = key.slice(0, colon);
	const id = key.slice(colon + 1);
	return colon > 0 && isKind(kind) && validId(kind, id) ? { kind, id } : null;
}

interface Put {
	kind: Kind;
	id: string;
	body: string;
}

function parsePut(entry: unknown): Put | string {
	if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
		return 'a put entry is not an object';
	}
	const { kind, id, doc } = entry as Record<string, unknown>;
	if (!isKind(kind)) {
		return 'unknown document kind';
	}
	if (!validId(kind, id)) {
		return `invalid id for ${kind}`;
	}
	if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
		return `the ${kind} document is not an object`;
	}
	const body = JSON.stringify(doc);
	if (body.length > MAX_DOCUMENT) {
		return `the ${kind} document is too large`;
	}
	if (kind === 'player' || kind === 'account') {
		const { name } = doc as Record<string, unknown>;
		if (typeof name !== 'string' || !NAME.test(name)) {
			return `the ${kind} document has no valid name`;
		}
	}
	return { kind, id, body };
}

/** `/profile unlink` in the game: the account belongs to nobody here any more, and older links are void. Nobody is logged out. */
async function accountGone(db: Db, store: Store, uuid: string, now: number): Promise<void> {
	await store.core.players.disconnect(db, uuid);
	await store.dropChanges(db, uuid);
	await store.revoke(db, uuid, now);
}

class Resync extends Error {
	readonly forget: boolean;

	constructor(forget: boolean) {
		super('resync');
		this.forget = forget;
	}
}

export async function publish(store: Store, request: unknown, now: number): Promise<Answer> {
	if (typeof request !== 'object' || request === null || Array.isArray(request)) {
		return bad('the request is not an object');
	}
	const { protocol, sync, phase, put, keep, remove, plugin } = request as Record<string, unknown>;
	if (protocol !== PROTOCOL) {
		return bad(`protocol ${String(protocol)} is not supported, this website speaks ${PROTOCOL}: update the older one`);
	}
	if (typeof sync !== 'string' || !SYNC.test(sync)) {
		return bad('invalid sync');
	}
	if (typeof phase !== 'string' || !PHASES.has(phase)) {
		return bad('unknown phase');
	}
	if (!Array.isArray(put) || !Array.isArray(keep) || !Array.isArray(remove)) {
		return bad('put, keep and remove must be lists');
	}
	if (put.length > MAX_PUTS || keep.length > MAX_KEYS || remove.length > MAX_KEYS) {
		return bad('too many entries');
	}
	const puts: Put[] = [];
	for (const entry of put) {
		const parsed = parsePut(entry);
		if (typeof parsed === 'string') {
			return bad(parsed);
		}
		puts.push(parsed);
	}
	const keeps = new Map<Kind, Set<string>>();
	for (const key of keep) {
		const parsed = parseKey(key);
		if (parsed === null) {
			return bad('invalid keep entry');
		}
		if (!keeps.has(parsed.kind)) {
			keeps.set(parsed.kind, new Set());
		}
		keeps.get(parsed.kind)!.add(parsed.id);
	}
	const removes: { kind: Kind; id: string }[] = [];
	for (const key of remove) {
		const parsed = parseKey(key);
		if (parsed === null) {
			return bad('invalid remove entry');
		}
		removes.push(parsed);
	}
	const full = phase !== 'update';
	if (!full && keeps.size > 0) {
		return bad('keep is only for a full sync');
	}

	try {
		await store.core.db.tx(async (db) => {
			const { sync: confirmed, pending_sync: pending, revision } = await store.meta(db);
			if (phase === 'full' || phase === 'full-start') {
				await store.setMeta(db, 'pending_sync', sync);
			} else if (phase === 'full-part' || phase === 'full-end') {
				if (pending !== sync) {
					throw new Resync(false);
				}
			} else if (confirmed !== sync) {
				throw new Resync(false);
			}
			for (const p of puts) {
				await store.putDocument(db, p.kind, p.id, p.body, sync, now);
			}
			for (const [kind, ids] of keeps) {
				const list = [...ids];
				if (await store.keepDocuments(db, kind, list, sync) !== list.length) {
					throw new Resync(true); // the website lost documents: everything again, in full
				}
			}
			for (const r of removes) {
				await store.deleteDocument(db, r.kind, r.id);
				if (r.kind === 'account') {
					await accountGone(db, store, r.id, now);
				}
			}
			if (phase === 'full' || phase === 'full-end') {
				for (const uuid of await store.staleIds(db, 'account', sync)) {
					await accountGone(db, store, uuid, now);
				}
				await store.deleteStale(db, sync);
				await store.setMeta(db, 'sync', sync);
				await store.deleteMeta(db, 'pending_sync');
			}
			await store.setMeta(db, 'last_publish', String(now));
			await store.setMeta(db, 'revision', String(Number(revision ?? 0) + 1));
			if (typeof plugin === 'string' && plugin.length <= 64) {
				await store.setMeta(db, 'plugin', plugin);
			}
		});
	} catch (error) {
		if (error instanceof Resync) {
			if (error.forget) {
				// Nothing of the broken sync is kept; the next one starts from scratch.
				await store.core.db.tx(async (db) => store.deleteMeta(db, 'pending_sync'));
			}
			return { status: 409, body: error.forget ? { error: 'resync', forget: true } : { error: 'resync' } };
		}
		throw error;
	}
	return { status: 200, body: { ok: true } };
}

export async function poll(store: Store, request: unknown, now: number): Promise<Answer> {
	if (typeof request !== 'object' || request === null || Array.isArray(request)) {
		return bad('the request is not an object');
	}
	const { protocol, ack } = request as Record<string, unknown>;
	if (protocol !== PROTOCOL) {
		return bad(`protocol ${String(protocol)} is not supported, this website speaks ${PROTOCOL}: update the older one`);
	}
	if (!Array.isArray(ack) || ack.length > 1000) {
		return bad('ack must be a list');
	}
	const acks: { id: number; result: 'applied' | 'rejected' }[] = [];
	for (const entry of ack) {
		const { id, result } = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
		if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || (result !== 'applied' && result !== 'rejected')) {
			return bad('invalid ack entry');
		}
		acks.push({ id, result });
	}
	const changes = await store.core.db.tx(async (db) => {
		for (const a of acks) {
			await store.finishChange(db, a.id, a.result, now);
		}
		await store.setMeta(db, 'last_poll', String(now));
		return store.pendingChanges(db, POLL_LIMIT);
	});
	return {
		status: 200,
		body: {
			changes: changes.map((c) => c.type === 'setting'
				? { id: c.id, uuid: c.uuid, type: 'setting', setting: c.setting, value: c.value }
				: { id: c.id, uuid: c.uuid, type: c.type })
		}
	};
}
