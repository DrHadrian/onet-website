/** The forms: reading them, and what staff change about them. Every change makes a new version. */
import { randomUUID } from 'node:crypto';
import { need, type User } from '../core/accounts.ts';
import type { Core } from '../core/core.ts';
import type { Db, Row } from '../core/db.ts';
import { Refused } from '../core/errors.ts';
import { lock } from '../core/schema.ts';
import { parseDefinition, starterForm, type FormDefinition } from '../../applications/form.ts';
import type { Tables } from './tables.ts';

export interface Form { id: string; slug: string; open: boolean; version: number; definition: FormDefinition; updated: number }
interface FormRow extends Row { id: string; slug: string; open: number; version: number; definition: string; updated: number }

const STARTED = 'apply.started';

export class Forms {
	private readonly core: Core;
	private readonly t: Tables;
	constructor(core: Core, t: Tables) { this.core = core; this.t = t; }

	/** A new website gets one closed form to start from. Only once: staff may delete it. */
	async start(): Promise<void> {
		if (await this.core.meta(STARTED) !== null) return;
		await this.core.db.tx(async (db) => {
			await this.insert(db, 'smp', starterForm(), 0);
			await this.core.setMeta(STARTED, String(this.core.now()), db);
		});
	}

	private async insert(db: Db, slug: string, form: FormDefinition, position: number): Promise<string> {
		const [id, now, definition] = [randomUUID(), this.core.now(), JSON.stringify(form)];
		await db.run(`INSERT INTO ${this.t.forms} (id, slug, open, version, definition, position, updated) VALUES (?, ?, 0, 1, ?, ?, ?)`, [id, slug, definition, position, now]);
		await db.run(`INSERT INTO ${this.t.form_versions} (form_id, version, definition, created) VALUES (?, 1, ?, ?)`, [id, definition, now]);
		return id;
	}

	private read(row: FormRow): Form {
		const parsed = parseDefinition(JSON.parse(row.definition));
		if (!parsed.ok) throw new Error(`form ${row.slug} is damaged: ${JSON.stringify(parsed.faults)}`);
		return { id: row.id, slug: row.slug, open: Number(row.open) === 1, version: Number(row.version), definition: parsed.form, updated: Number(row.updated) };
	}

	async all(db: Db = this.core.db): Promise<Form[]> {
		return (await db.all<FormRow>(`SELECT * FROM ${this.t.forms} ORDER BY position, slug`)).map((row) => this.read(row));
	}

	async get(by: 'id' | 'slug', value: string, db: Db = this.core.db): Promise<Form> {
		const row = await db.get<FormRow>(`SELECT * FROM ${this.t.forms} WHERE ${by === 'id' ? 'id' : 'slug'} = ?`, [value]);
		if (row === undefined) throw new Refused('not-found');
		return this.read(row);
	}

	/** The form as it was when an application was sent. */
	async at(id: string, version: number): Promise<FormDefinition> {
		const row = await this.core.db.get<{ definition: string }>(`SELECT definition FROM ${this.t.form_versions} WHERE form_id = ? AND version = ?`, [id, version]);
		const parsed = parseDefinition(JSON.parse(row?.definition ?? 'null'));
		if (!parsed.ok) throw new Error(`form ${id} version ${version} is missing or damaged`);
		return parsed.form;
	}

	// ---------------------------------------------------------------- changing them

	private slug(value: string): string {
		if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(value)) throw new Refused('slug');
		return value;
	}

	async create(user: User, slug: string): Promise<Form> {
		need(user, 'forms');
		const name = this.slug(slug);
		const none = { en: '', de: '' };
		const definition: FormDefinition = {
			...starterForm(), title: { en: 'New form', de: 'Neues Formular' }, intro: none, rules: [], whitelist: false,
			pages: [{ id: 'page-1', title: { en: 'Questions', de: 'Fragen' }, fields: [
				{ id: 'q-1', type: 'long', label: { en: 'Why are you applying?', de: 'Warum bewirbst du dich?' }, help: none, required: true, min: null, max: 1000, multiple: false, options: [], showIf: null }
			] }]
		};
		const id = await this.core.db.tx(async (db) => {
			if (await db.get(`SELECT id FROM ${this.t.forms} WHERE slug = ?`, [name]) !== undefined) throw new Refused('slug');
			const last = await db.get<{ p: number | null }>(`SELECT MAX(position) AS p FROM ${this.t.forms}`);
			await this.core.log(db, user, 'form.created', name);
			return this.insert(db, name, definition, Number(last?.p ?? 0) + 1);
		});
		return this.get('id', id);
	}

	/** Saves a new version. `version` is the one the editor started from, so two editors never overwrite each other. */
	async save(user: User, id: string, version: number, slug: string, input: unknown): Promise<Form> {
		need(user, 'forms');
		const name = this.slug(slug);
		const parsed = parseDefinition(input);
		if (!parsed.ok) throw new Refused('invalid', parsed.faults);
		const now = this.core.now();
		await this.core.db.tx(async (db) => {
			const row = await db.get<FormRow>(`SELECT * FROM ${this.t.forms} WHERE id = ?${lock(db)}`, [id]);
			if (row === undefined) throw new Refused('not-found');
			if (Number(row.version) !== version) throw new Refused('conflict');
			if (await db.get(`SELECT id FROM ${this.t.forms} WHERE slug = ? AND id <> ?`, [name, id]) !== undefined) throw new Refused('slug');
			const definition = JSON.stringify(parsed.form);
			await db.run(`UPDATE ${this.t.forms} SET slug = ?, version = ?, definition = ?, updated = ? WHERE id = ?`, [name, version + 1, definition, now, id]);
			await db.run(`INSERT INTO ${this.t.form_versions} (form_id, version, definition, created) VALUES (?, ?, ?, ?)`, [id, version + 1, definition, now]);
			await this.core.log(db, user, 'form.saved', name, `version ${version + 1}`);
		});
		return this.get('id', id);
	}

	async open(user: User, id: string, open: boolean): Promise<void> {
		need(user, 'forms');
		const form = await this.get('id', id);
		await this.core.db.run(`UPDATE ${this.t.forms} SET open = ? WHERE id = ?`, [open ? 1 : 0, id]);
		await this.core.log(this.core.db, user, open ? 'form.opened' : 'form.closed', form.slug);
	}

	/** Only a form nobody applied with can be deleted; any other is closed instead. */
	async delete(user: User, id: string): Promise<void> {
		need(user, 'forms');
		const form = await this.get('id', id);
		await this.core.db.tx(async (db) => {
			if (await db.get(`SELECT id FROM ${this.t.applications} WHERE form_id = ? LIMIT 1`, [id]) !== undefined) throw new Refused('conflict');
			for (const table of [this.t.drafts, this.t.form_versions]) await db.run(`DELETE FROM ${table} WHERE form_id = ?`, [id]);
			await db.run(`DELETE FROM ${this.t.forms} WHERE id = ?`, [id]);
			await this.core.log(db, user, 'form.deleted', form.slug);
		});
	}
}
