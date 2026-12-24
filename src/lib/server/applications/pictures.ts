/** Pictures in answers: who may upload, see and remove them. The files themselves are in core/images.ts. */
import { randomUUID } from 'node:crypto';
import type { User } from '../core/accounts.ts';
import type { Core } from '../core/core.ts';
import type { Db } from '../core/db.ts';
import { Refused } from '../core/errors.ts';
import { Images } from '../core/images.ts';
import { allFields } from '../../applications/form.ts';
import type { Form } from './forms.ts';
import type { Tables } from './tables.ts';

/** Uploaded but not sent, per person, so nobody fills the disk. */
const MAX_LOOSE = 24;

export class Pictures {
	readonly files: Images;
	private readonly core: Core;
	private readonly t: Tables;
	constructor(core: Core, t: Tables) { this.core = core; this.t = t; this.files = new Images(core.config.dataDir, 'applications'); }

	/** The caller has checked that the person may apply with this form. */
	async add(userId: string, form: Form, fieldId: string, input: Uint8Array): Promise<string> {
		const { db } = this.core;
		if (!allFields(form.definition).some((f) => f.id === fieldId && f.type === 'images')) throw new Refused('not-found');
		const loose = await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${this.t.images} WHERE user_id = ? AND application_id IS NULL`, [userId]);
		if (Number(loose?.n ?? 0) >= MAX_LOOSE) throw new Refused('too-many');
		const id = randomUUID();
		const saved = await this.files.save(id, input);
		if (saved === null) throw new Refused('picture');
		await db.run(`INSERT INTO ${this.t.images} (id, user_id, form_id, application_id, width, height, bytes, created) VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`, [id, userId, form.id, saved.width, saved.height, saved.bytes, this.core.now()]);
		return id;
	}

	/** Someone's own picture, as long as it isn't part of a sent application. */
	async remove(userId: string, id: string): Promise<void> {
		const gone = await this.core.db.run(`DELETE FROM ${this.t.images} WHERE id = ? AND user_id = ? AND application_id IS NULL`, [id, userId]);
		if (gone.changes === 1) await this.files.remove(id);
	}

	/** For the player who uploaded it, and for staff once the application was sent. Anyone else hears that it doesn't exist. */
	async read(user: User, id: string): Promise<Buffer> {
		const row = await this.core.db.get<{ user_id: string; application_id: string | null }>(`SELECT user_id, application_id FROM ${this.t.images} WHERE id = ?`, [id]);
		const allowed = row !== undefined && (row.user_id === user.id || (row.application_id !== null && user.rights.includes('view')));
		const data = allowed ? await this.files.read(id) : null;
		if (data === null) throw new Refused('not-found');
		return data;
	}

	/** Those the person uploaded for this form and hasn't sent yet. */
	async loose(userId: string, formId: string): Promise<Set<string>> {
		return new Set((await this.core.db.all<{ id: string }>(`SELECT id FROM ${this.t.images} WHERE user_id = ? AND form_id = ? AND application_id IS NULL`, [userId, formId])).map((r) => r.id));
	}

	async attach(db: Db, userId: string, ids: string[], application: string): Promise<void> {
		for (const id of ids) await db.run(`UPDATE ${this.t.images} SET application_id = ? WHERE id = ? AND user_id = ? AND application_id IS NULL`, [application, id, userId]);
	}

	/** Forgets the pictures of an application inside a transaction. Returns what to delete from the disk afterwards. */
	async detach(db: Db, application: string): Promise<string[]> {
		const ids = (await db.all<{ id: string }>(`SELECT id FROM ${this.t.images} WHERE application_id = ?`, [application])).map((r) => r.id);
		await db.run(`DELETE FROM ${this.t.images} WHERE application_id = ?`, [application]);
		return ids;
	}
	async deleteFiles(ids: string[]): Promise<void> {
		for (const id of ids) await this.files.remove(id);
	}

	/** Deletes what was never sent: all of someone's, or everything older than `before`. */
	async deleteLoose(which: { userId: string } | { before: number }): Promise<void> {
		const [where, value] = 'userId' in which ? ['user_id = ?', which.userId] : ['created < ?', which.before];
		for (const { id, user_id } of await this.core.db.all<{ id: string; user_id: string }>(`SELECT id, user_id FROM ${this.t.images} WHERE application_id IS NULL AND ${where} LIMIT 500`, [value])) await this.remove(user_id, id);
	}
}
