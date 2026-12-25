/** How long things are kept, and what the site knows about one person: their download and their deletion. */
import { randomUUID } from 'node:crypto';
import type { Core } from '../core/core.ts';
import type { Db } from '../core/db.ts';
import type { Forms } from './forms.ts';
import type { Pictures } from './pictures.ts';
import type { Sending } from './sending.ts';
import type { Whitelist } from './whitelist.ts';
import type { ApplicationRow, Tables } from './tables.ts';

/** Unfinished forms and their pictures, after the last change. */
const DRAFT_LIFE = 30 * 86_400_000;
/** Requests for a second account that were refused or taken back. */
const REFUSED_LIFE = 30 * 86_400_000;

export class Keeping {
	private readonly core: Core;
	private readonly t: Tables;
	private readonly parts: { forms: Forms; pictures: Pictures; sending: Sending; whitelist: Whitelist };
	constructor(core: Core, t: Tables, parts: Keeping['parts']) { this.core = core; this.t = t; this.parts = parts; }

	async exportOf(userId: string): Promise<object> {
		const unfinished = [];
		for (const form of await this.parts.forms.all()) {
			const answers = await this.parts.sending.draft(userId, form.id);
			if (Object.keys(answers).length > 0) unfinished.push({ form: form.slug, answers });
		}
		const written = (table: string, what: string) => this.core.db.all(`SELECT application_id AS application, ${what}, created FROM ${table} WHERE user_id = ? ORDER BY created`, [userId]);
		return {
			sent: await this.parts.sending.mine(userId), unfinished, secondAccounts: await this.parts.whitelist.requestsOf(userId),
			// Only staff have these: what they wrote about other people's applications.
			votes: await written(this.t.votes, 'vote, reason, message, note'), comments: await written(this.t.comments, 'text')
		};
	}

	/**
	 * A block stays, so it can't be escaped this way. So do the votes behind a decision, until the application goes.
	 * Whoever was accepted stays on the whitelist (Adrian, 24 Dec): of an accepted application only the Minecraft account and
	 * the result are kept, with their allowed second accounts, under a made-up id that no Discord account can have. The age of
	 * the Discord account goes too: together with the date it would nearly say which one it was.
	 */
	async forget(userId: string): Promise<void> {
		const { db, jobs } = this.core;
		const whitelist = new Set((await this.parts.forms.all()).filter((f) => f.definition.whitelist).map((f) => f.id));
		const gone = `gone-${randomUUID().replaceAll('-', '').slice(0, 17)}`;
		let kept = false;
		for (const { id, status, form_id } of await db.all<Pick<ApplicationRow, 'id' | 'status' | 'form_id'>>(`SELECT id, status, form_id FROM ${this.t.applications} WHERE user_id = ?`, [userId])) {
			if (status !== 'accepted' || !whitelist.has(form_id)) { await this.erase(id); continue; }
			await this.strip(id, (tx) => tx.run(`UPDATE ${this.t.applications} SET user_id = ?, user_name = '', discord_days = 0, search = LOWER(COALESCE(mc_name, '')), active = NULL WHERE id = ?`, [gone, id]).then(() => jobs.cancel(tx, id, 'all')));
			kept = true;
		}
		await this.parts.pictures.deleteLoose({ userId });
		for (const { id } of await this.parts.whitelist.requestsOf(userId)) await jobs.cancel(db, id, 'all');
		if (kept) await db.run(`UPDATE ${this.t.accounts} SET user_id = ?, user_name = '' WHERE user_id = ? AND status = 'allowed'`, [gone, userId]);
		await db.run(`DELETE FROM ${this.t.votes} WHERE user_id = ? AND application_id IN (SELECT id FROM ${this.t.applications} WHERE status = 'waiting')`, [userId]);
		for (const table of [this.t.drafts, this.t.accounts, this.t.later, this.t.comments, this.t.app_codes, this.t.devices]) await db.run(`DELETE FROM ${table} WHERE user_id = ?`, [userId]);
	}

	/** Someone with an application or a half-written one stays known, also without a login. */
	async needs(userId: string): Promise<boolean> {
		for (const table of [this.t.applications, this.t.drafts, this.t.accounts]) if (await this.core.db.get(`SELECT user_id FROM ${table} WHERE user_id = ? LIMIT 1`, [userId]) !== undefined) return true;
		return false;
	}

	/** What staff keep next to an application. */
	private notes(): string[] { return [this.t.votes, this.t.later, this.t.comments]; }

	private async erase(id: string): Promise<void> {
		const pictures = await this.core.db.tx(async (db) => {
			const files = await this.parts.pictures.detach(db, id);
			for (const table of this.notes()) await db.run(`DELETE FROM ${table} WHERE application_id = ?`, [id]);
			await db.run(`DELETE FROM ${this.t.applications} WHERE id = ?`, [id]);
			await this.core.jobs.cancel(db, id, 'all');
			return files;
		});
		await this.parts.pictures.deleteFiles(pictures);
	}

	/** Of an accepted application, keeps only the Minecraft account and the result (for the whitelist). */
	private async strip(id: string, also?: (tx: Db) => Promise<unknown>): Promise<void> {
		const pictures = await this.core.db.tx(async (tx) => {
			for (const table of this.notes()) await tx.run(`DELETE FROM ${table} WHERE application_id = ?`, [id]);
			await tx.run(`UPDATE ${this.t.applications} SET answers = '{}', flags = '[]', message = NULL, reason = NULL, purge_at = NULL WHERE id = ?`, [id]);
			await also?.(tx);
			return this.parts.pictures.detach(tx, id);
		});
		await this.parts.pictures.deleteFiles(pictures);
	}

	/** Deletes what is past its time. Accepted players keep name and result (for the whitelist), nothing else. */
	async tidy(): Promise<void> {
		const { db } = this.core;
		const now = this.core.now();
		for (const row of await db.all<Pick<ApplicationRow, 'id' | 'status'>>(`SELECT id, status FROM ${this.t.applications} WHERE purge_at <= ? AND status <> 'waiting' LIMIT 200`, [now])) {
			if (row.status !== 'accepted') await this.erase(row.id);
			else await this.strip(row.id);
		}
		await this.parts.pictures.deleteLoose({ before: now - DRAFT_LIFE });
		await db.run(`DELETE FROM ${this.t.drafts} WHERE updated < ?`, [now - DRAFT_LIFE]);
		await db.run(`DELETE FROM ${this.t.app_codes} WHERE expires < ?`, [now]);
		// Without an application of their own, nobody has a second account.
		await db.run(`DELETE FROM ${this.t.accounts} WHERE (status IN ('refused', 'taken') AND decided_at < ?) OR user_id NOT IN (SELECT user_id FROM ${this.t.applications})`, [now - REFUSED_LIFE]);
	}
}
