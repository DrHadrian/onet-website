/** The player's side: whether they may apply, their saved answers, sending, and following the result. */
import { randomUUID } from 'node:crypto';
import type { User } from '../core/accounts.ts';
import type { Core } from '../core/core.ts';
import { createdAt } from '../core/discord.ts';
import { Refused } from '../core/errors.ts';
import { lookup } from '../core/minecraft.ts';
import { lock, upsert } from '../core/schema.ts';
import { allFields, appliedRules, askedAnswers, problems, visibleFields, type Answers, type Facts, type FormDefinition, type Problem } from '../../applications/form.ts';
import type { Text } from '../../lang.ts';
import { shownAnswers, type ShownAnswer } from './answers.ts';
import type { Blocks } from './blocks.ts';
import type { Form } from './forms.ts';
import { CHECK_NAME, SHARED, UNCHECKED, type Names } from './names.ts';
import type { Pictures } from './pictures.ts';
import { PUSH } from './pushes.ts';
import type { ApplicationRow, Status, Tables } from './tables.ts';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** How long an application the player took back is kept. */
const WITHDRAWN_LIFE = 7 * DAY;

/** Whether the player may send a form now; if not, why. */
export type Standing = { state: 'ok' | 'closed' | 'blocked' } | { state: 'active'; id: string } | { state: 'wait'; until: number };
export interface OwnApplication { id: string; formId: string; title: Text; status: Status; created: number; decided: number | null; reason: Text | null; message: string | null; reapplyAt: number | null; answers: ShownAnswer[] }

export class Sending {
	private readonly core: Core;
	private readonly t: Tables;
	private readonly pictures: Pictures;
	private readonly names: Names;
	private readonly blocks: Blocks;
	constructor(core: Core, t: Tables, parts: { pictures: Pictures; names: Names; blocks: Blocks }) {
		this.core = core;
		this.t = t;
		this.pictures = parts.pictures;
		this.names = parts.names;
		this.blocks = parts.blocks;
	}

	async facts(userId: string, formId: string): Promise<Facts> {
		const row = await this.core.db.get<{ n: number | null }>(`SELECT MAX(attempt) AS n FROM ${this.t.applications} WHERE user_id = ? AND form_id = ?`, [userId, formId]);
		return { discordDays: Math.max(0, Math.floor((this.core.now() - createdAt(userId)) / DAY)), attempt: Number(row?.n ?? 0) + 1 };
	}

	async standing(userId: string, form: Form): Promise<Standing> {
		const { db } = this.core;
		const now = this.core.now();
		const last = await db.get<ApplicationRow>(`SELECT * FROM ${this.t.applications} WHERE user_id = ? AND form_id = ? AND status <> 'withdrawn' ORDER BY created DESC LIMIT 1`, [userId, form.id]);
		if (last !== undefined && (last.active !== null || Number(last.effective_at ?? 0) > now)) return { state: 'active', id: last.id };
		if (!form.open) return { state: 'closed' };
		if (await this.blocks.has(userId)) return { state: 'blocked' };
		if (last !== undefined && Number(last.reapply_at ?? 0) > now) return { state: 'wait', until: Number(last.reapply_at) };
		return { state: 'ok' };
	}

	async draft(userId: string, formId: string): Promise<Answers> {
		const row = await this.core.db.get<{ answers: string }>(`SELECT answers FROM ${this.t.drafts} WHERE user_id = ? AND form_id = ?`, [userId, formId]);
		return row === undefined ? {} : JSON.parse(row.answers) as Answers;
	}

	/** Keeps what the player typed so far; only answers to this form's own questions. */
	async saveDraft(userId: string, form: Form, page: Answers): Promise<Answers> {
		const { db } = this.core;
		const known = new Set(allFields(form.definition).map((f) => f.id));
		const merged = Object.fromEntries(Object.entries({ ...await this.draft(userId, form.id), ...page }).filter(([id]) => known.has(id)));
		await db.run(upsert(db, this.t.drafts, ['user_id', 'form_id', 'answers', 'updated'], ['user_id', 'form_id']), [userId, form.id, JSON.stringify(merged), this.core.now()]);
		return merged;
	}

	async addPicture(userId: string, form: Form, fieldId: string, input: Uint8Array): Promise<string> {
		if ((await this.standing(userId, form)).state !== 'ok') throw new Refused('closed');
		return this.pictures.add(userId, form, fieldId, input);
	}

	/** Sends the saved answers. Whatever refuses it, the answers stay saved. */
	async send(user: User, form: Form): Promise<string> {
		const { db, config, jobs } = this.core;
		const standing = await this.standing(user.id, form);
		if (standing.state !== 'ok') throw new Refused(standing.state, standing);
		const facts = await this.facts(user.id, form.id);
		const draft = await this.draft(user.id, form.id);
		const fields = visibleFields(form.definition, draft, facts);
		const answers = askedAnswers(form.definition, draft, facts);
		for (const field of fields) if (['short', 'long'].includes(field.type) && typeof answers[field.id] === 'string') answers[field.id] = String(answers[field.id]).trim();
		const picturesIn = (id: string): string[] => (answers[id] as string[] | undefined) ?? [];
		const pictureFields = fields.filter((f) => f.type === 'images');

		const found: Record<string, Problem> = problems(form.definition, draft, facts);
		const mine = pictureFields.length > 0 ? await this.pictures.loose(user.id, form.id) : new Set<string>();
		for (const field of pictureFields) if (picturesIn(field.id).some((id) => !mine.has(id))) found[field.id] = { key: 'bad-choice' };
		if (Object.keys(found).length > 0) throw new Refused('invalid', found);
		const stop = appliedRules(form.definition, draft, facts, 'stop');
		if (stop.length > 0) throw new Refused('stopped', stop[0].text);
		const flags: Text[] = appliedRules(form.definition, draft, facts, 'flag').map((r) => r.text);

		const question = fields.find((f) => f.type === 'minecraft' && answers[f.id] !== undefined);
		const account = question === undefined ? null : await lookup(config.mojang, String(answers[question.id]));
		if (question !== undefined && account?.state === 'unknown') throw new Refused('invalid', { [question.id]: { key: 'bad-name' } });
		if (question !== undefined && account?.state === 'found') answers[question.id] = account.name;
		if (account?.state === 'unreachable') flags.push(UNCHECKED);
		if (account?.state === 'found' && await this.names.usedByOthers(account.uuid, user.id)) flags.push(SHARED);
		await this.onDiscord(user.id);

		const [id, now] = [randomUUID(), this.core.now()];
		const name = question === undefined ? null : String(answers[question.id]);
		const uuid = account?.state === 'found' ? account.uuid : null;
		try {
			await db.tx(async (tx) => {
				await tx.run(`INSERT INTO ${this.t.applications} (id, form_id, form_version, user_id, user_name, lang, mc_name, mc_uuid, search, status, answers, flags, discord_days, attempt, created, active)
					VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?, ?, ?, 1)`,
				[id, form.id, form.version, user.id, user.name, user.lang, name, uuid, `${name ?? ''} ${user.name}`.trim().toLowerCase().slice(0, 100), JSON.stringify(answers), JSON.stringify(flags), facts.discordDays, facts.attempt, now]);
				await this.pictures.attach(tx, user.id, pictureFields.flatMap((f) => picturesIn(f.id)), id);
				await tx.run(`DELETE FROM ${this.t.drafts} WHERE user_id = ? AND form_id = ?`, [user.id, form.id]);
				await jobs.add(tx, PUSH, id, { event: 'new' }, now);
				if (account?.state === 'unreachable') await jobs.add(tx, CHECK_NAME, id, {}, now + 5 * MINUTE);
			});
		} catch (error) {
			// Two sends at once (double click, two tabs): the database lets only one through.
			if (/unique|duplicate/i.test(String(error))) throw new Refused('active');
			throw error;
		}
		return id;
	}

	/** The result comes by Discord message and the team is there, so people have to be on our server. */
	private async onDiscord(userId: string): Promise<void> {
		const { discord } = this.core;
		if (!discord.bot) throw new Refused('unreachable');
		const member = await discord.member(userId).catch((error: unknown) => {
			console.error('Could not check who is on Discord:', String(error));
			throw new Refused('unreachable');
		});
		if (member === null) throw new Refused('not-member');
	}

	/** The player's own applications. A decision shows only once it can't be undone any more. */
	async mine(userId: string): Promise<OwnApplication[]> {
		const rows = await this.core.db.all<ApplicationRow & { definition: string }>(
			`SELECT a.*, v.definition FROM ${this.t.applications} a JOIN ${this.t.form_versions} v ON v.form_id = a.form_id AND v.version = a.form_version WHERE a.user_id = ? ORDER BY a.created DESC`, [userId]);
		return rows.map((row) => {
			const known = row.effective_at === null || Number(row.effective_at) <= this.core.now();
			const form = JSON.parse(row.definition) as FormDefinition;
			return {
				id: row.id, formId: row.form_id, title: form.title, status: known ? row.status : 'waiting', created: Number(row.created), decided: known && row.decided_at !== null ? Number(row.decided_at) : null,
				reason: known ? form.reasons.find((r) => r.id === row.reason)?.label ?? null : null, message: known ? row.message : null,
				reapplyAt: known && row.status === 'rejected' && row.reapply_at !== null ? Number(row.reapply_at) : null,
				answers: shownAnswers(form, JSON.parse(row.answers) as Answers)
			};
		});
	}

	async withdraw(user: User, id: string): Promise<void> {
		const now = this.core.now();
		await this.core.db.tx(async (db) => {
			const row = await db.get<ApplicationRow>(`SELECT * FROM ${this.t.applications} WHERE id = ?${lock(db)}`, [id]);
			if (row === undefined || row.user_id !== user.id) throw new Refused('not-found');
			if (row.status !== 'waiting') throw new Refused('decided');
			await db.run(`UPDATE ${this.t.applications} SET status = 'withdrawn', active = NULL, decided_at = ?, purge_at = ? WHERE id = ?`, [now, now + WITHDRAWN_LIFE, id]);
			await this.core.jobs.cancel(db, id);
		});
	}
}
