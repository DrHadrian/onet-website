/** Notifications on staff's phones. They say what happened and how many wait, never names or answers. */
import type { Core } from '../core/core.ts';
import type { Push } from './firebase.ts';
import { readPushPrefs, type PushPrefs } from './phones.ts';
import type { Review } from './review.ts';
import type { ApplicationRow, Tables } from './tables.ts';

export const PUSH = 'apply.push';
const HOUR = 3_600_000;

interface Phone { key: string; user: string; token: string; prefs: PushPrefs; lastPush: number; lastDaily: string; waiting: boolean }

export class Pushes {
	private readonly core: Core;
	private readonly t: Tables;
	private readonly review: Review;
	private readonly push: Push | null;
	constructor(core: Core, t: Tables, review: Review, push: Push | null) {
		this.core = core;
		this.t = t;
		this.review = review;
		this.push = push;
		core.jobs.handle(PUSH, async (job) => {
			const row = push === null ? undefined : await core.db.get<ApplicationRow>(`SELECT * FROM ${t.applications} WHERE id = ?`, [job.subject]);
			if (row === undefined) return;
			if (job.payload.event === 'comment') await this.commented(row, String(job.payload.by));
			else if (row.status === 'waiting') await this.arrived(row);
		});
	}

	/** Phones whose owner still has the right to see applications. */
	private async phones(): Promise<Phone[]> {
		const rows = await this.core.db.all<{ session_hash: string; user_id: string; token: string; prefs: string; last_push: number; last_daily: string; waiting: number; roles: string; roles_at: number }>(
			`SELECT d.*, u.roles, u.roles_at FROM ${this.t.devices} d JOIN ${this.core.t.users} u ON u.id = d.user_id WHERE d.token IS NOT NULL`);
		const out: Phone[] = [];
		for (const r of rows) {
			if (!(await this.core.accounts.rights(r.user_id, JSON.parse(r.roles) as string[], Number(r.roles_at))).includes('view')) continue;
			out.push({ key: r.session_hash, user: r.user_id, token: r.token, prefs: readPushPrefs(JSON.parse(r.prefs)), lastPush: Number(r.last_push), lastDaily: r.last_daily, waiting: Number(r.waiting) === 1 });
		}
		return out;
	}

	private async tell(phone: Phone, data: Record<string, string>): Promise<void> {
		if (await this.push?.send(phone.token, data) === 'gone') await this.core.db.run(`UPDATE ${this.t.devices} SET token = NULL WHERE session_hash = ?`, [phone.key]);
	}

	/** To everyone who voted or commented on it, except the one who wrote just now. */
	private async commented(row: ApplicationRow, by: string): Promise<void> {
		const people = await this.core.db.all<{ user_id: string }>(`SELECT user_id FROM ${this.t.comments} WHERE application_id = ? UNION SELECT user_id FROM ${this.t.votes} WHERE application_id = ?`, [row.id, row.id]);
		const involved = new Set(people.map((p) => p.user_id));
		for (const phone of await this.phones()) {
			if (phone.prefs.comments && involved.has(phone.user) && phone.user !== by && phone.user !== row.user_id) await this.tell(phone, { event: 'comment', application: row.id });
		}
	}

	private async arrived(row: ApplicationRow): Promise<void> {
		const { db } = this.core;
		const now = this.core.now();
		for (const phone of await this.phones()) {
			const { prefs } = phone;
			if (phone.user === row.user_id || prefs.new === 'off' || (prefs.forms !== null && !prefs.forms.includes(row.form_id))) continue;
			if (prefs.new === 'hourly' && now - phone.lastPush < HOUR) {
				await db.run(`UPDATE ${this.t.devices} SET waiting = 1 WHERE session_hash = ?`, [phone.key]);
				continue;
			}
			await db.run(`UPDATE ${this.t.devices} SET last_push = ?, waiting = 0 WHERE session_hash = ?`, [now, phone.key]);
			await this.tell(phone, { event: 'new', application: row.id, count: String(await this.review.openFor(phone.user, prefs.forms)) });
		}
	}

	/** Collected messages ("at most one an hour") and daily reminders. Runs about twice a minute. */
	async remind(): Promise<void> {
		if (this.push === null) return;
		const now = this.core.now();
		// The Swedish way of writing it is 2027-01-31 18:00.
		const [today, time] = new Intl.DateTimeFormat('sv-SE', { timeZone: this.core.config.timeZone, dateStyle: 'short', timeStyle: 'short' }).format(now).split(' ');
		const count = (phone: Phone, event: string) => this.review.openFor(phone.user, phone.prefs.forms).then((n) => (n > 0 ? this.tell(phone, { event, count: String(n) }) : undefined));
		for (const phone of await this.phones()) {
			if (phone.waiting && phone.prefs.new === 'hourly' && now - phone.lastPush >= HOUR) {
				await this.core.db.run(`UPDATE ${this.t.devices} SET last_push = ?, waiting = 0 WHERE session_hash = ?`, [now, phone.key]);
				await count(phone, 'summary');
			}
			if (phone.prefs.daily !== null && phone.lastDaily !== today && time >= phone.prefs.daily) {
				await this.core.db.run(`UPDATE ${this.t.devices} SET last_daily = ? WHERE session_hash = ?`, [today, phone.key]);
				await count(phone, 'daily');
			}
		}
	}
}
