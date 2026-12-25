/** What staff see and decide. The website and the app use the same methods, so both follow the same rules. */
import { need, type User } from '../core/accounts.ts';
import type { Core } from '../core/core.ts';
import type { Db, Param } from '../core/db.ts';
import { Refused } from '../core/errors.ts';
import { lock, upsert } from '../core/schema.ts';
import { LIMITS, type Answers, type FormDefinition } from '../../applications/form.ts';
import type { Text } from '../../lang.ts';
import { shownAnswers, type ShownAnswer } from './answers.ts';
import type { Forms } from './forms.ts';
import { PUSH } from './pushes.ts';
import { MESSAGE, ROLE } from './results.ts';
import type { ApplicationRow, Status, Tables } from './tables.ts';

const DAY = 86_400_000;
/** How long a decision can be undone before the player hears about it. */
export const UNDO = 10_000;

export type Vote = 'accept' | 'reject';
export interface Filter { status: Status | 'later'; formId?: string | null; search?: string; before?: string | null; limit?: number }
export interface ListItem { id: string; formId: string; form: Text; name: string; uuid: string | null; discord: string; status: Status; created: number; votes: number; votesNeeded: number; flagged: boolean }
/** One application as staff see it. The app reads this too (docs/api.md): fields may be added, never changed. */
export interface Detail {
	id: string; formId: string; form: Text; status: Status; name: string; uuid: string | null; discord: { id: string; name: string; days: number }; created: number; attempt: number; flags: Text[]; answers: ShownAnswer[];
	votes: { given: number; accept: number; reject: number; mine: Vote | null; list: { name: string; vote: Vote; reason: Text | null; note: string | null; created: number }[] | null };
	comments: { id: number; name: string; mine: boolean; text: string; created: number }[];
	decision: { at: number; by: string | null; reason: Text | null; message: string | null } | null;
	later: boolean; own: boolean; can: { vote: boolean; undo: boolean; reopen: boolean }; undoUntil: number | null;
	reasons: FormDefinition['reasons']; reapplyDays: number; failed: { kind: string; error: string }[]; earlier: { id: string; status: Status; created: number }[];
}

type VoteRow = { user_id: string; user_name: string; vote: Vote; reason: string | null; message: string | null; note: string | null; created: number };
const clean = (value: string | null | undefined): string | null => (value ?? '').replace(/\r\n/g, '\n').trim().slice(0, LIMITS.text) || null;

export class Review {
	private readonly core: Core;
	private readonly t: Tables;
	private readonly forms: Forms;
	constructor(core: Core, t: Tables, forms: Forms) { this.core = core; this.t = t; this.forms = forms; }

	private async row(db: Db, id: string, locked = false): Promise<ApplicationRow> {
		const row = await db.get<ApplicationRow>(`SELECT * FROM ${this.t.applications} WHERE id = ?${locked ? lock(db) : ''}`, [id]);
		if (row === undefined) throw new Refused('not-found');
		return row;
	}

	// ---------------------------------------------------------------- looking

	/** SQL for the waiting applications someone hasn't voted on, without their own. Takes the person's id twice. */
	private todo(): string {
		return `a.status = 'waiting' AND a.user_id <> ? AND NOT EXISTS (SELECT 1 FROM ${this.t.votes} v WHERE v.application_id = a.id AND v.user_id = ?)`;
	}

	/** How many applications wait for someone, in all forms or only these. */
	async openFor(userId: string, forms: string[] | null): Promise<number> {
		if (forms?.length === 0) return 0;
		const only = forms === null ? '' : ` AND a.form_id IN (${forms.map(() => '?').join(', ')})`;
		return Number((await this.core.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${this.t.applications} a WHERE ${this.todo()}${only}`, [userId, userId, ...(forms ?? [])]))?.n ?? 0);
	}

	/** The applications this staff member still has to look at: oldest first, "later" ones at the end. */
	async stack(user: User, formId: string | null, limit = 20): Promise<{ total: number; ids: string[] }> {
		need(user, 'view');
		const rows = await this.core.db.all<{ id: string }>(`SELECT a.id FROM ${this.t.applications} a LEFT JOIN ${this.t.later} l ON l.application_id = a.id AND l.user_id = ?
			WHERE ${this.todo()}${formId === null ? '' : ' AND a.form_id = ?'} ORDER BY CASE WHEN l.created IS NULL THEN 0 ELSE 1 END, l.created, a.created LIMIT ${Math.min(50, Math.max(1, Math.trunc(limit)))}`,
		[user.id, user.id, user.id, ...(formId === null ? [] : [formId])]);
		return { total: await this.openFor(user.id, formId === null ? null : [formId]), ids: rows.map((r) => r.id) };
	}

	async list(user: User, filter: Filter): Promise<{ items: ListItem[]; next: string | null }> {
		need(user, 'view');
		const limit = Math.min(100, Math.max(1, Math.trunc(filter.limit ?? 50)));
		const where = ['a.status = ?'];
		const params: Param[] = [filter.status === 'later' ? 'waiting' : filter.status];
		if (filter.status === 'later') { where.push(`EXISTS (SELECT 1 FROM ${this.t.later} l WHERE l.application_id = a.id AND l.user_id = ?)`); params.push(user.id); }
		if (filter.formId) { where.push('a.form_id = ?'); params.push(filter.formId); }
		const search = (filter.search ?? '').trim().toLowerCase().slice(0, 60);
		if (search !== '') { where.push(`a.search LIKE ? ESCAPE '!'`); params.push(`%${search.replace(/[!%_]/g, '!$&')}%`); }
		// Waiting ones oldest first (they've waited longest), decided ones newest first.
		const [direction, beyond] = filter.status === 'waiting' || filter.status === 'later' ? ['ASC', '>'] : ['DESC', '<'];
		const cursor = /^(\d{1,15})_([0-9a-f-]{36})$/.exec(filter.before ?? '');
		if (cursor !== null) {
			where.push(`(a.created ${beyond} ? OR (a.created = ? AND a.id ${beyond} ?))`);
			params.push(Number(cursor[1]), Number(cursor[1]), cursor[2]);
		}
		const rows = await this.core.db.all<ApplicationRow & { votes: number }>(`SELECT a.*, (SELECT COUNT(*) FROM ${this.t.votes} v WHERE v.application_id = a.id) AS votes FROM ${this.t.applications} a
			WHERE ${where.join(' AND ')} ORDER BY a.created ${direction}, a.id ${direction} LIMIT ${limit + 1}`, params);
		const forms = new Map((await this.forms.all()).map((f) => [f.id, f.definition]));
		const items = rows.slice(0, limit).map((r): ListItem => ({
			id: r.id, formId: r.form_id, form: forms.get(r.form_id)?.title ?? { en: '', de: '' }, name: r.mc_name ?? r.user_name, uuid: r.mc_uuid, discord: r.user_name, status: r.status, created: Number(r.created),
			votes: Number(r.votes), votesNeeded: forms.get(r.form_id)?.votes.accept ?? 1, flagged: r.flags !== '[]'
		}));
		const last = items.at(-1);
		return { items, next: rows.length > limit && last !== undefined ? `${last.created}_${last.id}` : null };
	}

	/** Waiting applications per form. */
	async counts(user: User): Promise<Record<string, number>> {
		need(user, 'view');
		const rows = await this.core.db.all<{ form_id: string; n: number }>(`SELECT form_id, COUNT(*) AS n FROM ${this.t.applications} WHERE status = 'waiting' GROUP BY form_id`);
		return Object.fromEntries(rows.map((r) => [r.form_id, Number(r.n)]));
	}

	async detail(user: User, id: string): Promise<Detail> {
		need(user, 'view');
		const { db, jobs } = this.core;
		const row = await this.row(db, id);
		const [then, { definition: form }, votes, comments, later, failed, earlier] = await Promise.all([
			this.forms.at(row.form_id, Number(row.form_version)), this.forms.get('id', row.form_id),
			db.all<VoteRow>(`SELECT * FROM ${this.t.votes} WHERE application_id = ? ORDER BY created`, [id]),
			db.all<{ id: number; user_id: string; user_name: string; text: string; created: number }>(`SELECT * FROM ${this.t.comments} WHERE application_id = ? ORDER BY id`, [id]),
			db.get(`SELECT user_id FROM ${this.t.later} WHERE application_id = ? AND user_id = ?`, [id, user.id]),
			jobs.failed(id),
			db.all<ApplicationRow>(`SELECT * FROM ${this.t.applications} WHERE user_id = ? AND id <> ? AND created < ? ORDER BY created DESC LIMIT 10`, [row.user_id, id, row.created])
		]);
		const [waiting, own, decides] = [row.status === 'waiting', row.user_id === user.id, user.rights.includes('decide')];
		const mine = votes.find((v) => v.user_id === user.id)?.vote ?? null;
		const undoUntil = Number(row.effective_at ?? 0) > this.core.now() ? Number(row.effective_at) : null;
		const label = (reason: string | null) => [...form.reasons, ...then.reasons].find((r) => r.id === reason)?.label ?? null;
		return {
			id: row.id, formId: row.form_id, form: form.title, status: row.status, name: row.mc_name ?? row.user_name, uuid: row.mc_uuid, discord: { id: row.user_id, name: row.user_name, days: Number(row.discord_days) },
			created: Number(row.created), attempt: Number(row.attempt), flags: JSON.parse(row.flags) as Text[], answers: shownAnswers(then, JSON.parse(row.answers) as Answers),
			votes: {
				given: votes.length, accept: form.votes.accept, reject: form.votes.reject, mine,
				// Votes stay hidden until you voted yourself, so nobody just follows the others.
				list: mine !== null || !waiting ? votes.map((v) => ({ name: v.user_name, vote: v.vote, reason: label(v.reason), note: v.note, created: Number(v.created) })) : null
			},
			comments: comments.map((c) => ({ id: Number(c.id), name: c.user_name, mine: c.user_id === user.id, text: c.text, created: Number(c.created) })),
			decision: waiting || row.decided_at === null ? null : { at: Number(row.decided_at), by: votes.find((v) => v.user_id === row.decided_by)?.user_name ?? null, reason: label(row.reason), message: row.message },
			later: later !== undefined, own,
			can: {
				vote: decides && waiting && mine === null && !own,
				undo: decides && mine !== null && (waiting || (row.decided_by === user.id && undoUntil !== null)),
				reopen: decides && !own && (row.status === 'accepted' || row.status === 'rejected') && undoUntil === null
			},
			undoUntil, reasons: form.reasons, reapplyDays: form.reapplyDays,
			failed: failed.map((f) => ({ kind: f.kind.replace('apply.', ''), error: f.error })),
			earlier: earlier.map((e) => ({ id: e.id, status: e.status, created: Number(e.created) }))
		};
	}

	// ---------------------------------------------------------------- deciding

	async vote(user: User, id: string, vote: Vote, extra: { reason?: string | null; message?: string | null; note?: string | null } = {}): Promise<{ status: Status; undoUntil: number | null }> {
		need(user, 'decide');
		const { jobs, now: clock } = this.core;
		return this.core.db.tx(async (db) => {
			const row = await this.row(db, id, true);
			if (row.user_id === user.id) throw new Refused('own');
			if (row.status !== 'waiting') throw new Refused('decided');
			if (await db.get(`SELECT user_id FROM ${this.t.votes} WHERE application_id = ? AND user_id = ?`, [id, user.id]) !== undefined) throw new Refused('decided');
			const form = (await this.forms.get('id', row.form_id, db)).definition;
			const reason = vote === 'reject' && extra.reason ? extra.reason : null;
			if (reason !== null && !form.reasons.some((r) => r.id === reason)) throw new Refused('invalid');
			const now = clock();
			await db.run(`INSERT INTO ${this.t.votes} (application_id, user_id, user_name, vote, reason, message, note, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [id, user.id, user.name, vote, reason, clean(extra.message), clean(extra.note), now]);
			await db.run(`DELETE FROM ${this.t.later} WHERE application_id = ? AND user_id = ?`, [id, user.id]);
			await this.core.log(db, user, `vote.${vote}`, id);
			const same = await db.all<{ reason: string | null; message: string | null }>(`SELECT reason, message FROM ${this.t.votes} WHERE application_id = ? AND vote = ? ORDER BY created DESC`, [id, vote]);
			if (same.length < form.votes[vote]) return { status: 'waiting', undoUntil: null };

			const accepted = vote === 'accept';
			const status: Status = accepted ? 'accepted' : 'rejected';
			const until = now + UNDO;
			const keep = accepted ? form.keepDays.accepted : Math.max(form.keepDays.rejected, form.reapplyDays);
			await db.run(`UPDATE ${this.t.applications} SET status = ?, decided_at = ?, effective_at = ?, decided_by = ?, reason = ?, message = ?, reapply_at = ?, purge_at = ?, active = ? WHERE id = ?`, [
				status, now, until, user.id, same.find((v) => v.reason !== null)?.reason ?? null, same.find((v) => v.message !== null)?.message ?? null,
				accepted ? null : now + form.reapplyDays * DAY, keep === 0 ? null : now + keep * DAY, accepted ? 1 : null, id
			]);
			await jobs.add(db, MESSAGE, id, {}, until);
			if (accepted && form.roleId !== '') await jobs.add(db, ROLE, id, { role: form.roleId, on: true }, until);
			await this.core.log(db, user, `application.${status}`, id);
			return { status, undoUntil: until };
		});
	}

	/** Takes back your own vote: while the application waits, or for a few seconds after your vote decided it. */
	async undo(user: User, id: string): Promise<void> {
		need(user, 'decide');
		await this.core.db.tx(async (db) => {
			const row = await this.row(db, id, true);
			if (row.status !== 'waiting') {
				if (row.decided_by !== user.id || Number(row.effective_at ?? 0) <= this.core.now()) throw new Refused('too-late');
				await this.reset(db, id);
			}
			if ((await db.run(`DELETE FROM ${this.t.votes} WHERE application_id = ? AND user_id = ?`, [id, user.id])).changes !== 1) throw new Refused('not-found');
			await this.core.log(db, user, 'vote.undone', id);
		});
	}

	private async reset(db: Db, id: string): Promise<void> {
		await this.core.jobs.cancel(db, id, 'all', [MESSAGE, ROLE]);
		await db.run(`UPDATE ${this.t.applications} SET status = 'waiting', decided_at = NULL, effective_at = NULL, decided_by = NULL, reason = NULL, message = NULL, reapply_at = NULL, purge_at = NULL, active = 1 WHERE id = ?`, [id]);
	}

	/** Puts a decided application back to waiting, with all votes cleared. The role and the whitelist go too. */
	async reopen(user: User, id: string): Promise<void> {
		need(user, 'decide');
		await this.core.db.tx(async (db) => {
			const row = await this.row(db, id, true);
			if (row.user_id === user.id) throw new Refused('own');
			if (row.status !== 'accepted' && row.status !== 'rejected') throw new Refused('conflict');
			if (await db.get(`SELECT id FROM ${this.t.applications} WHERE user_id = ? AND form_id = ? AND created > ? LIMIT 1`, [row.user_id, row.form_id, row.created]) !== undefined) throw new Refused('newer');
			await this.reset(db, id);
			await db.run(`DELETE FROM ${this.t.votes} WHERE application_id = ?`, [id]);
			const role = (await this.forms.get('id', row.form_id, db)).definition.roleId;
			if (row.status === 'accepted' && role !== '') await this.core.jobs.add(db, ROLE, id, { role, on: false }, this.core.now());
			await this.core.log(db, user, 'application.reopened', id, row.status);
		});
	}

	/** Lets a rejected player apply again right away. */
	async allowAgain(user: User, id: string): Promise<void> {
		need(user, 'decide');
		const { db } = this.core;
		const row = await this.row(db, id);
		if (row.user_id === user.id) throw new Refused('own');
		if (row.status !== 'rejected') throw new Refused('conflict');
		await db.run(`UPDATE ${this.t.applications} SET reapply_at = ? WHERE id = ? AND status = 'rejected'`, [this.core.now(), id]);
		await this.core.log(db, user, 'player.may-reapply', id);
	}

	// ---------------------------------------------------------------- notes among staff

	/** Moves an application to the end of your own stack, or back. */
	async later(user: User, id: string, on: boolean): Promise<void> {
		need(user, 'view');
		const { db } = this.core;
		await this.row(db, id);
		if (on) await db.run(upsert(db, this.t.later, ['application_id', 'user_id', 'created'], ['application_id', 'user_id']), [id, user.id, this.core.now()]);
		else await db.run(`DELETE FROM ${this.t.later} WHERE application_id = ? AND user_id = ?`, [id, user.id]);
	}

	async comment(user: User, id: string, text: string): Promise<void> {
		need(user, 'view');
		const value = clean(text);
		if (value === null) throw new Refused('invalid');
		await this.core.db.tx(async (db) => {
			await this.row(db, id, true);
			await db.run(`INSERT INTO ${this.t.comments} (application_id, user_id, user_name, text, created) VALUES (?, ?, ?, ?, ?)`, [id, user.id, user.name, value, this.core.now()]);
			await this.core.jobs.add(db, PUSH, id, { event: 'comment', by: user.id }, this.core.now());
		});
	}

	async deleteComment(user: User, comment: number): Promise<void> {
		need(user, 'view');
		if ((await this.core.db.run(`DELETE FROM ${this.t.comments} WHERE id = ? AND user_id = ?`, [comment, user.id])).changes !== 1) throw new Refused('not-found');
	}
}
