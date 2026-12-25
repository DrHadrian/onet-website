/** How long things are kept, and what the site knows about one person: their download and their deletion. */
import type { Core } from '../core/core.ts';
import type { Forms } from './forms.ts';
import type { Pictures } from './pictures.ts';
import type { Sending } from './sending.ts';
import type { ApplicationRow, Tables } from './tables.ts';

/** Unfinished forms and their pictures, after the last change. */
const DRAFT_LIFE = 30 * 86_400_000;

export class Keeping {
	private readonly core: Core;
	private readonly t: Tables;
	private readonly parts: { forms: Forms; pictures: Pictures; sending: Sending };
	constructor(core: Core, t: Tables, parts: Keeping['parts']) { this.core = core; this.t = t; this.parts = parts; }

	async exportOf(userId: string): Promise<object> {
		const unfinished = [];
		for (const form of await this.parts.forms.all()) {
			const answers = await this.parts.sending.draft(userId, form.id);
			if (Object.keys(answers).length > 0) unfinished.push({ form: form.slug, answers });
		}
		return { sent: await this.parts.sending.mine(userId), unfinished };
	}

	async forget(userId: string): Promise<void> {
		const { db } = this.core;
		for (const { id } of await db.all<{ id: string }>(`SELECT id FROM ${this.t.applications} WHERE user_id = ?`, [userId])) await this.erase(id);
		await this.parts.pictures.deleteLoose({ userId });
		await db.run(`DELETE FROM ${this.t.drafts} WHERE user_id = ?`, [userId]);
	}

	/** Someone with an application or a half-written one stays known, also without a login. */
	async needs(userId: string): Promise<boolean> {
		for (const table of [this.t.applications, this.t.drafts]) if (await this.core.db.get(`SELECT user_id FROM ${table} WHERE user_id = ? LIMIT 1`, [userId]) !== undefined) return true;
		return false;
	}

	private async erase(id: string): Promise<void> {
		const pictures = await this.core.db.tx(async (db) => {
			const files = await this.parts.pictures.detach(db, id);
			await db.run(`DELETE FROM ${this.t.applications} WHERE id = ?`, [id]);
			await this.core.jobs.cancel(db, id, 'all');
			return files;
		});
		await this.parts.pictures.deleteFiles(pictures);
	}

	/** Deletes what is past its time. Accepted players keep name and result (for the whitelist), nothing else. */
	async tidy(): Promise<void> {
		const { db } = this.core;
		const now = this.core.now();
		for (const row of await db.all<Pick<ApplicationRow, 'id' | 'status'>>(`SELECT id, status FROM ${this.t.applications} WHERE purge_at <= ? AND status <> 'waiting' LIMIT 200`, [now])) {
			if (row.status !== 'accepted') { await this.erase(row.id); continue; }
			const pictures = await db.tx(async (tx) => {
				await tx.run(`UPDATE ${this.t.applications} SET answers = '{}', flags = '[]', message = NULL, reason = NULL, purge_at = NULL WHERE id = ?`, [row.id]);
				return this.parts.pictures.detach(tx, row.id);
			});
			await this.parts.pictures.deleteFiles(pictures);
		}
		await this.parts.pictures.deleteLoose({ before: now - DRAFT_LIFE });
		await db.run(`DELETE FROM ${this.t.drafts} WHERE updated < ?`, [now - DRAFT_LIFE]);
	}
}
