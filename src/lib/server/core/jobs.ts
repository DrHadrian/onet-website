/**
 * What leaves the site (messages, roles, notifications, name checks). A job is written in the same transaction as the
 * decision behind it, so neither happens without the other. Failed ones are tried again, later and later, and must be safe to repeat.
 */
import type { Core } from './core.ts';
import type { Db, Row } from './db.ts';
import { DiscordError } from './discord.ts';

const MINUTE = 60_000;
const TRIES = 8;
export interface Job { id: number; kind: string; subject: string | null; payload: Record<string, unknown> }
interface JobRow extends Row { id: number; kind: string; subject: string | null; payload: string; due: number; attempts: number }

export class Jobs {
	private readonly core: Core;
	private readonly handlers = new Map<string, (job: Job) => Promise<void>>();
	constructor(core: Core) { this.core = core; }

	/** Kinds start with the area's name: `apply.message`. */
	handle(kind: string, run: (job: Job) => Promise<void>): void { this.handlers.set(kind, run); }

	/** `subject` is what the job is about (an application), to find or cancel it later. */
	async add(db: Db, kind: string, subject: string | null, payload: object, due: number): Promise<void> {
		await db.run(`INSERT INTO ${this.core.t.jobs} (kind, subject, payload, due, attempts, state) VALUES (?, ?, ?, ?, 0, 'open')`, [kind, subject, JSON.stringify(payload), due]);
	}

	/** Forgets the jobs about something: only the waiting ones, or all of them; only these kinds, or every kind. */
	async cancel(db: Db, subject: string, which: 'open' | 'all' = 'open', kinds: string[] = []): Promise<void> {
		const only = `${which === 'open' ? " AND state = 'open'" : ''}${kinds.length > 0 ? ` AND kind IN (${kinds.map(() => '?').join(', ')})` : ''}`;
		await db.run(`DELETE FROM ${this.core.t.jobs} WHERE subject = ?${only}`, [subject, ...kinds]);
	}

	/** Jobs about something that failed for good, so staff can see it. */
	async failed(subject: string): Promise<{ kind: string; error: string }[]> {
		return (await this.core.db.all<{ kind: string; error: string | null }>(`SELECT kind, error FROM ${this.core.t.jobs} WHERE subject = ? AND state = 'failed' ORDER BY id`, [subject])).map((j) => ({ kind: j.kind, error: j.error ?? '' }));
	}

	/** Does what is due. Returns how many worked. */
	async work(): Promise<number> {
		const { db, t } = this.core;
		const jobs = await db.all<JobRow>(`SELECT * FROM ${t.jobs} WHERE state = 'open' AND due <= ? ORDER BY due, id LIMIT 25`, [this.core.now()]);
		let done = 0;
		for (const job of jobs) {
			const run = this.handlers.get(job.kind);
			if (run === undefined) continue; // its area is off at the moment; the job waits
			// Moving the due time claims the job, so a second process or a crash can't run it twice at once.
			const claimed = await db.run(`UPDATE ${t.jobs} SET due = ?, attempts = attempts + 1 WHERE id = ? AND state = 'open' AND due = ?`, [this.core.now() + 2 * MINUTE, job.id, job.due]);
			if (claimed.changes !== 1) continue;
			try {
				await run({ id: Number(job.id), kind: job.kind, subject: job.subject, payload: JSON.parse(job.payload) as Record<string, unknown> });
				await db.run(`DELETE FROM ${t.jobs} WHERE id = ?`, [job.id]);
				done += 1;
			} catch (error) {
				const attempts = Number(job.attempts) + 1;
				const final = (error instanceof DiscordError && error.final) || attempts >= TRIES;
				const wait = error instanceof DiscordError && error.retryAfter > 0 ? error.retryAfter * 1000 : Math.min(6 * 60, 2 ** attempts) * MINUTE;
				const message = error instanceof DiscordError && error.code === 50007 ? 'blocked' : error instanceof Error ? error.message : String(error);
				await db.run(`UPDATE ${t.jobs} SET state = ?, due = ?, error = ? WHERE id = ?`, [final ? 'failed' : 'open', this.core.now() + wait, message.slice(0, 200), job.id]);
			}
		}
		return done;
	}
}
