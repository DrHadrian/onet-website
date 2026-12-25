/**
 * Minecraft accounts that belong to someone. The only proof is the link from the game (`/profile link`); a name never
 * joins anything. An account belongs to one person at a time.
 */
import type { Core } from './core.ts';
import type { Db } from './db.ts';
import { upsert } from './schema.ts';

const MONTH = 30 * 86_400_000;

export interface Player { uuid: string; name: string; linked: number }
/** An account someone had until another person proved it as theirs. */
export interface Moved { uuid: string; name: string; at: number }

export class Players {
	private readonly core: Core;
	constructor(core: Core) { this.core = core; }

	/** Someone's accounts, the first connected one first. */
	async of(userId: string): Promise<Player[]> {
		return (await this.core.db.all<{ uuid: string; name: string; linked: number }>(`SELECT uuid, name, linked FROM ${this.core.t.minecraft} WHERE user_id = ? ORDER BY linked, uuid`, [userId]))
			.map((p) => ({ uuid: p.uuid, name: p.name, linked: Number(p.linked) }));
	}

	/** Every account connected before `at`. */
	async connectedBefore(at: number, db: Db): Promise<string[]> {
		return (await db.all<{ uuid: string }>(`SELECT uuid FROM ${this.core.t.minecraft} WHERE linked < ?`, [at])).map((p) => p.uuid);
	}

	async owner(uuid: string, db: Db = this.core.db): Promise<string | null> {
		return (await db.get<{ user_id: string }>(`SELECT user_id FROM ${this.core.t.minecraft} WHERE uuid = ?`, [uuid]))?.user_id ?? null;
	}

	/** Connects an account whose owner has just proven it in the game. It leaves whoever had it before, and they are told. */
	async connect(db: Db, userId: string, player: { uuid: string; name: string }): Promise<{ from: string | null }> {
		const from = await this.owner(player.uuid, db);
		await db.run(`DELETE FROM ${this.core.t.minecraft} WHERE uuid = ?`, [player.uuid]);
		await db.run(`INSERT INTO ${this.core.t.minecraft} (uuid, name, user_id, linked) VALUES (?, ?, ?, ?)`, [player.uuid, player.name, userId, this.core.now()]);
		await this.seen(userId, player.uuid, db);
		if (from === null || from === userId) return { from: null };
		await db.run(upsert(db, this.core.t.moved, ['uuid', 'user_id', 'name', 'at'], ['uuid', 'user_id']), [player.uuid, from, player.name, this.core.now()]);
		return { from };
	}

	async disconnect(db: Db, uuid: string): Promise<void> {
		await db.run(`DELETE FROM ${this.core.t.minecraft} WHERE uuid = ?`, [uuid]);
	}

	/** What someone lost to another person lately, until they say they have seen it. */
	async movedFrom(userId: string): Promise<Moved[]> {
		return (await this.core.db.all<{ uuid: string; name: string; at: number }>(`SELECT uuid, name, at FROM ${this.core.t.moved} WHERE user_id = ? ORDER BY at DESC`, [userId]))
			.map((m) => ({ uuid: m.uuid, name: m.name, at: Number(m.at) }));
	}
	async seen(userId: string, uuid: string, db: Db = this.core.db): Promise<void> {
		await db.run(`DELETE FROM ${this.core.t.moved} WHERE user_id = ? AND uuid = ?`, [userId, uuid]);
	}

	async tidy(): Promise<void> {
		await this.core.db.run(`DELETE FROM ${this.core.t.moved} WHERE at < ?`, [this.core.now() - MONTH]);
	}
}
