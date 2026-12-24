/**
 * People, their logins and what staff may do. One person is one Discord account. Staff rights come from Discord roles
 * and are asked for again every few minutes; owners are in the settings.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { Lang } from '../../lang.ts';
import type { Core } from './core.ts';
import type { Db } from './db.ts';
import { Refused } from './errors.ts';
import { upsert } from './schema.ts';

export const RIGHTS = ['view', 'decide', 'forms', 'content', 'settings'] as const;
export type Right = (typeof RIGHTS)[number];
export interface User { id: string; name: string; lang: Lang; rights: Right[]; session: string; kind: 'web' | 'app' }

const DAY = 86_400_000;
const MINUTE = 60_000;
const LIFE = { web: 30 * DAY, app: 90 * DAY };
export const WEB_LIFE_SECONDS = LIFE.web / 1000;
/** Roles are asked for again after this; if Discord doesn't answer, the last answer counts for a short while. */
const ROLES_FRESH = 5 * MINUTE;
const ROLES_LAST = 30 * MINUTE;
export const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
/** 256 random bits. The database only ever sees the hash. */
export const token = (): string => randomBytes(32).toString('base64url');

export function need(user: User, right: Right): void {
	if (!user.rights.includes(right)) throw new Refused('forbidden');
}

export class Accounts {
	private readonly core: Core;
	constructor(core: Core) { this.core = core; }

	async signIn(who: { id: string; name: string }, lang: Lang, kind: 'web' | 'app' = 'web', device = ''): Promise<string> {
		const { db: main, t } = this.core;
		const now = this.core.now();
		const value = token();
		await main.tx(async (db) => {
			if (await db.get(`SELECT id FROM ${t.users} WHERE id = ?`, [who.id]) === undefined) {
				await db.run(upsert(db, t.users, ['id', 'name', 'lang', 'roles', 'roles_at', 'created', 'seen'], ['id']), [who.id, who.name, lang, '[]', 0, now, now]);
			} else {
				// A new login always asks Discord for the roles again.
				await db.run(`UPDATE ${t.users} SET name = ?, lang = ?, seen = ?, roles_at = 0 WHERE id = ?`, [who.name, lang, now, who.id]);
			}
			await db.run(`INSERT INTO ${t.sessions} (id_hash, user_id, kind, device, created, renewed, expires) VALUES (?, ?, ?, ?, ?, ?, ?)`, [hash(value), who.id, kind, device.slice(0, 80), now, now, now + LIFE[kind]]);
		});
		return value;
	}

	async session(value: string, kind: 'web' | 'app'): Promise<(User & { renewed: boolean }) | null> {
		if (!TOKEN.test(value)) return null;
		const { db, t } = this.core;
		const now = this.core.now();
		const key = hash(value);
		const row = await db.get<{ user_id: string; renewed: number; expires: number; kind: string; name: string; lang: Lang; roles: string; roles_at: number }>(
			`SELECT s.user_id, s.renewed, s.expires, s.kind, u.name, u.lang, u.roles, u.roles_at FROM ${t.sessions} s JOIN ${t.users} u ON u.id = s.user_id WHERE s.id_hash = ?`, [key]);
		if (row === undefined || row.kind !== kind || Number(row.expires) < now) return null;
		const renewed = now - Number(row.renewed) > DAY;
		if (renewed) await db.run(`UPDATE ${t.sessions} SET renewed = ?, expires = ? WHERE id_hash = ?`, [now, now + LIFE[kind], key]);
		const rights = await this.rights(row.user_id, JSON.parse(row.roles) as string[], Number(row.roles_at));
		// An app without rights has nothing to show: losing the role ends its login for good.
		if (kind === 'app' && !rights.includes('view')) {
			await this.endSession(key);
			return null;
		}
		return { id: row.user_id, name: row.name, lang: row.lang, rights, session: key, kind, renewed };
	}

	/** What someone may do now. Pass what the database knows about their roles. */
	async rights(id: string, roles: string[], at: number): Promise<Right[]> {
		const { db, t, discord, config } = this.core;
		if (config.owners.includes(id)) return [...RIGHTS];
		if (!discord.bot) return [];
		const map = await this.roleRights();
		if (Object.keys(map).length === 0) return [];
		const now = this.core.now();
		let current = roles;
		if (now - at > ROLES_FRESH) {
			try {
				current = (await discord.member(id))?.roles ?? [];
				await db.run(`UPDATE ${t.users} SET roles = ?, roles_at = ? WHERE id = ?`, [JSON.stringify(current), now, id]);
			} catch (error) {
				console.error('Could not read the Discord roles:', String(error));
				if (now - at > ROLES_LAST) return [];
			}
		}
		const granted = new Set(current.flatMap((role) => map[role] ?? []));
		// Deciding, forms and settings can't be done without seeing applications. Editing content can.
		if (granted.has('decide') || granted.has('forms') || granted.has('settings')) granted.add('view');
		return RIGHTS.filter((right) => granted.has(right));
	}

	async endSession(key: string): Promise<void> {
		for (const area of this.core.areas) await area.sessionEnded?.(key);
		await this.core.db.run(`DELETE FROM ${this.core.t.sessions} WHERE id_hash = ?`, [key]);
	}

	async roleRights(): Promise<Record<string, Right[]>> {
		return JSON.parse(await this.core.meta('role-rights') ?? '{}') as Record<string, Right[]>;
	}

	async setRoleRights(user: User, input: Record<string, string[]>): Promise<void> {
		need(user, 'settings');
		const map: Record<string, Right[]> = {};
		for (const [role, rights] of Object.entries(input).slice(0, 100)) {
			if (!/^\d{15,22}$/.test(role)) throw new Refused('invalid');
			const valid = RIGHTS.filter((r) => rights.includes(r));
			if (valid.length > 0) map[role] = valid;
		}
		// Only owners hand out the right to change settings; otherwise one role could make itself all-powerful.
		if (!this.core.config.owners.includes(user.id)) {
			const before = await this.roleRights();
			for (const role of new Set([...Object.keys(before), ...Object.keys(map)])) {
				if ((before[role] ?? []).includes('settings') !== (map[role] ?? []).includes('settings')) throw new Refused('forbidden');
			}
		}
		await this.core.setMeta('role-rights', JSON.stringify(map));
		await this.core.log(this.core.db, user, 'settings.roles', '', JSON.stringify(map));
	}

	/** Logins from the staff app, for the settings page. */
	async phones(user: User): Promise<{ key: string; name: string; device: string; seen: number }[]> {
		need(user, 'settings');
		const { db, t } = this.core;
		return (await db.all<{ id_hash: string; name: string; device: string; renewed: number }>(`SELECT s.id_hash, u.name, s.device, s.renewed FROM ${t.sessions} s JOIN ${t.users} u ON u.id = s.user_id WHERE s.kind = 'app' ORDER BY s.renewed DESC LIMIT 200`))
			.map((p) => ({ key: p.id_hash, name: p.name, device: p.device, seen: Number(p.renewed) }));
	}

	async endPhone(user: User, key: string): Promise<void> {
		need(user, 'settings');
		const { db, t } = this.core;
		if (await db.get(`SELECT id_hash FROM ${t.sessions} WHERE id_hash = ? AND kind = 'app'`, [key]) === undefined) throw new Refused('not-found');
		await this.endSession(key);
		await this.core.log(db, user, 'app.unlinked', key.slice(0, 12));
	}

	/** Everything the site keeps about someone, area by area (Art. 15 and 20 GDPR). */
	async exportOf(user: User): Promise<Record<string, unknown>> {
		const { db, t } = this.core;
		const row = await db.get<{ created: number; seen: number }>(`SELECT created, seen FROM ${t.users} WHERE id = ?`, [user.id]);
		const out: Record<string, unknown> = { account: { discord: { id: user.id, name: user.name }, language: user.lang, created: new Date(Number(row?.created)).toISOString(), lastLogin: new Date(Number(row?.seen)).toISOString() } };
		out.minecraft = (await this.core.players.of(user.id)).map((p) => ({ uuid: p.uuid, name: p.name, connected: new Date(p.linked).toISOString() }));
		out.movedToSomeoneElse = (await this.core.players.movedFrom(user.id)).map((p) => ({ uuid: p.uuid, name: p.name, moved: new Date(p.at).toISOString() }));
		for (const area of this.core.areas) if (area.exportOf) out[area.name] = await area.exportOf(user.id);
		return out;
	}

	/** Deletes everything about someone (Art. 17 GDPR). */
	async remove(user: User): Promise<void> {
		const { db: main, t } = this.core;
		for (const area of this.core.areas) await area.forget?.(user.id);
		await main.tx(async (db) => {
			for (const table of [t.minecraft, t.moved]) await db.run(`DELETE FROM ${table} WHERE user_id = ?`, [user.id]);
			await db.run(`DELETE FROM ${t.sessions} WHERE user_id = ?`, [user.id]);
			await db.run(`DELETE FROM ${t.users} WHERE id = ?`, [user.id]);
		});
	}

	/** People without a login whom no area needs are forgotten after 30 days. */
	async tidy(): Promise<void> {
		const { db: main, t } = this.core;
		const now = this.core.now();
		for (const { id_hash } of await main.all<{ id_hash: string }>(`SELECT id_hash FROM ${t.sessions} WHERE expires < ? LIMIT 500`, [now])) await this.endSession(id_hash);
		const idle = await main.all<{ id: string }>(`SELECT id FROM ${t.users} WHERE seen < ? AND NOT EXISTS (SELECT 1 FROM ${t.sessions} s WHERE s.user_id = ${t.users}.id) AND NOT EXISTS (SELECT 1 FROM ${t.minecraft} m WHERE m.user_id = ${t.users}.id) LIMIT 500`, [now - 30 * DAY]);
		for (const { id } of idle) {
			let needed = false;
			for (const area of this.core.areas) needed ||= await area.needs?.(id) ?? false;
			if (!needed) await main.run(`DELETE FROM ${t.users} WHERE id = ?`, [id]);
		}
	}
}
