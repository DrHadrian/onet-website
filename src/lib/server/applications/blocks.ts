/** People who may not apply. A block stays when they delete their account, so it can't be escaped that way. */
import { need, type User } from '../core/accounts.ts';
import type { Core } from '../core/core.ts';
import { Refused } from '../core/errors.ts';
import { upsert } from '../core/schema.ts';
import type { ApplicationRow, Tables } from './tables.ts';

export class Blocks {
	private readonly core: Core;
	private readonly t: Tables;
	constructor(core: Core, t: Tables) { this.core = core; this.t = t; }

	async has(userId: string): Promise<boolean> {
		return await this.core.db.get(`SELECT user_id FROM ${this.t.blocks} WHERE user_id = ?`, [userId]) !== undefined;
	}

	/** Blocks whoever sent this application. */
	async block(user: User, application: string): Promise<void> {
		need(user, 'decide');
		const { db } = this.core;
		const row = await db.get<ApplicationRow>(`SELECT * FROM ${this.t.applications} WHERE id = ?`, [application]);
		if (row === undefined) throw new Refused('not-found');
		if (row.user_id === user.id) throw new Refused('own');
		await db.run(upsert(db, this.t.blocks, ['user_id', 'user_name', 'created_by', 'created'], ['user_id']), [row.user_id, row.user_name, user.id, this.core.now()]);
		await this.core.log(db, user, 'player.blocked', row.user_id, row.user_name);
	}

	async unblock(user: User, id: string): Promise<void> {
		need(user, 'decide');
		const { db } = this.core;
		const row = await db.get<{ user_name: string }>(`SELECT user_name FROM ${this.t.blocks} WHERE user_id = ?`, [id]);
		if (row === undefined) throw new Refused('not-found');
		if (id === user.id) throw new Refused('own');
		await db.run(`DELETE FROM ${this.t.blocks} WHERE user_id = ?`, [id]);
		await this.core.log(db, user, 'player.unblocked', id, row.user_name);
	}

	async list(user: User): Promise<{ id: string; name: string; created: number }[]> {
		need(user, 'decide');
		return (await this.core.db.all<{ user_id: string; user_name: string; created: number }>(`SELECT * FROM ${this.t.blocks} ORDER BY created DESC LIMIT 200`)).map((b) => ({ id: b.user_id, name: b.user_name, created: Number(b.created) }));
	}
}
