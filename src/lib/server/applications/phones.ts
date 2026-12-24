/** The staff app: linking a phone, and its notification settings. The login itself is one of the core's sessions. */
import { createHash } from 'node:crypto';
import { hash, need, token, TOKEN, type User } from '../core/accounts.ts';
import type { Core } from '../core/core.ts';
import { Refused } from '../core/errors.ts';
import { upsert } from '../core/schema.ts';
import type { Lang } from '../../lang.ts';
import type { Tables } from './tables.ts';

const CODE_LIFE = 2 * 60_000;

/** `forms` null means every form, also ones made later. */
export interface PushPrefs { new: 'each' | 'hourly' | 'off'; comments: boolean; daily: string | null; forms: string[] | null }

/** What the app sent or the database holds; anything that makes no sense becomes the default. */
export function readPushPrefs(input: unknown): PushPrefs {
	const o = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
	return {
		new: o.new === 'hourly' || o.new === 'off' ? o.new : 'each',
		comments: o.comments !== false,
		daily: typeof o.daily === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.daily) ? o.daily : null,
		forms: Array.isArray(o.forms) ? o.forms.filter((f): f is string => typeof f === 'string' && f.length <= 36).slice(0, 50) : null
	};
}

export class Phones {
	private readonly core: Core;
	private readonly t: Tables;
	constructor(core: Core, t: Tables) { this.core = core; this.t = t; }

	/** A code for the app that only works together with the app's own secret (PKCE). */
	async code(user: User, challenge: string): Promise<string> {
		need(user, 'view');
		if (!/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw new Refused('invalid');
		const value = token();
		await this.core.db.run(`INSERT INTO ${this.t.app_codes} (code_hash, user_id, challenge, expires) VALUES (?, ?, ?, ?)`, [hash(value), user.id, challenge, this.core.now() + CODE_LIFE]);
		return value;
	}

	/** The app's login for a code, or null. */
	async signIn(code: string, verifier: string, device: string): Promise<string | null> {
		if (!TOKEN.test(code) || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return null;
		const { db, accounts } = this.core;
		const key = hash(code);
		const row = await db.get<{ user_id: string; challenge: string; expires: number }>(`SELECT * FROM ${this.t.app_codes} WHERE code_hash = ?`, [key]);
		// Whoever deletes the code gets to use it, so it works exactly once.
		if (row === undefined || (await db.run(`DELETE FROM ${this.t.app_codes} WHERE code_hash = ?`, [key])).changes !== 1) return null;
		if (Number(row.expires) < this.core.now() || createHash('sha256').update(verifier).digest('base64url') !== row.challenge) return null;
		const user = await db.get<{ id: string; name: string; lang: Lang }>(`SELECT id, name, lang FROM ${this.core.t.users} WHERE id = ?`, [row.user_id]);
		if (user === undefined) return null;
		await this.core.log(db, user, 'app.linked', user.id, device);
		return accounts.signIn(user, user.lang, 'app', device);
	}

	async device(user: User): Promise<{ prefs: PushPrefs; registered: boolean }> {
		const row = await this.core.db.get<{ prefs: string; token: string | null }>(`SELECT prefs, token FROM ${this.t.devices} WHERE session_hash = ?`, [user.session]);
		return { prefs: readPushPrefs(JSON.parse(row?.prefs ?? 'null')), registered: row?.token != null };
	}

	/** Changes the address for notifications (null: none) or the settings; what is undefined stays. */
	async setDevice(user: User, pushToken: string | null | undefined, prefs: unknown): Promise<PushPrefs> {
		const { db } = this.core;
		if (typeof pushToken === 'string' && (pushToken.length < 20 || pushToken.length > 512)) throw new Refused('invalid');
		const before = await db.get<{ prefs: string; token: string | null; last_push: number; last_daily: string; waiting: number }>(`SELECT * FROM ${this.t.devices} WHERE session_hash = ?`, [user.session]);
		const next = readPushPrefs(prefs === undefined ? JSON.parse(before?.prefs ?? 'null') : prefs);
		const address = pushToken === undefined ? before?.token ?? null : pushToken;
		// One phone, one login: the same phone linked again must not get everything twice.
		if (address !== null) await db.run(`DELETE FROM ${this.t.devices} WHERE token = ? AND session_hash <> ?`, [address, user.session]);
		await db.run(upsert(db, this.t.devices, ['session_hash', 'user_id', 'token', 'prefs', 'last_push', 'last_daily', 'waiting'], ['session_hash']),
			[user.session, user.id, address, JSON.stringify(next), Number(before?.last_push ?? 0), before?.last_daily ?? '', Number(before?.waiting ?? 0)]);
		return next;
	}

	async forgetDevice(session: string): Promise<void> {
		await this.core.db.run(`DELETE FROM ${this.t.devices} WHERE session_hash = ?`, [session]);
	}
}
