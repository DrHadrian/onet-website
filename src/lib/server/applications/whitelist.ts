/** Who may join the network: accepted players with their checked account, and second accounts staff allowed. */
import { randomUUID } from 'node:crypto';
import { need, type User } from '../core/accounts.ts';
import type { Core } from '../core/core.ts';
import type { Db, Param, Row } from '../core/db.ts';
import { Refused } from '../core/errors.ts';
import { lookup } from '../core/minecraft.ts';
import { RateLimit } from '../core/ratelimit.ts';
import { lock } from '../core/schema.ts';
import { t as say } from '../../i18n/index.ts';
import type { Lang } from '../../lang.ts';
import type { Blocks } from './blocks.ts';
import type { Forms } from './forms.ts';
import type { Tables } from './tables.ts';

const TOLD = 'apply.account';
/** Second accounts one person may have or ask for at a time. */
const MAX_ACCOUNTS = 3;

export type RequestStatus = 'waiting' | 'allowed' | 'refused' | 'taken';
/** A second account someone asked for. `taken`: it was allowed, and staff took that back. */
export interface AccountRequest { id: string; name: string; uuid: string; status: RequestStatus; created: number; decided: number | null }
/** The same for staff, with whose it is and their application. */
export interface StaffRequest extends AccountRequest { by: string; main: string | null; application: string | null; own: boolean }
interface AccountRow extends Row { id: string; user_id: string; user_name: string; mc_name: string; mc_uuid: string; status: RequestStatus; created: number; decided_at: number | null }

const toRequest = (r: AccountRow): AccountRequest => ({ id: r.id, name: r.mc_name, uuid: r.mc_uuid, status: r.status, created: Number(r.created), decided: r.decided_at === null ? null : Number(r.decided_at) });

export class Whitelist {
	private readonly core: Core;
	private readonly t: Tables;
	private readonly forms: Forms;
	private readonly blocks: Blocks;
	/** Every try asks Mojang. */
	private readonly tries = new RateLimit(10, 3_600_000);
	constructor(core: Core, t: Tables, forms: Forms, blocks: Blocks) {
		this.core = core;
		this.t = t;
		this.forms = forms;
		this.blocks = blocks;
		core.jobs.handle(TOLD, (job) => this.tell(job.subject ?? ''));
	}

	/** SQL for "accepted through a whitelist form, and it can't be undone any more", with its values. */
	private async effective(db: Db): Promise<{ sql: string; params: Param[] }> {
		const forms = (await this.forms.all(db)).filter((f) => f.definition.whitelist).map((f) => f.id);
		if (forms.length === 0) return { sql: '1 = 0', params: [] };
		return { sql: `a.status = 'accepted' AND a.effective_at <= ? AND a.form_id IN (${forms.map(() => '?').join(', ')})`, params: [this.core.now(), ...forms] };
	}

	/** Everyone who may join, each account once. Accounts Mojang hasn't confirmed yet are left out. */
	async accepted(db: Db = this.core.db): Promise<{ uuid: string; name: string }[]> {
		const { sql, params } = await this.effective(db);
		const main = await db.all<{ uuid: string; name: string }>(`SELECT a.mc_uuid AS uuid, a.mc_name AS name FROM ${this.t.applications} a WHERE ${sql} AND a.mc_uuid IS NOT NULL`, params);
		const second = await db.all<{ uuid: string; name: string }>(`SELECT s.mc_uuid AS uuid, s.mc_name AS name FROM ${this.t.accounts} s WHERE s.status = 'allowed' AND EXISTS (SELECT 1 FROM ${this.t.applications} a WHERE a.user_id = s.user_id AND ${sql})`, params);
		const all = new Map([...second, ...main].map(({ uuid, name }) => [uuid, { uuid, name }]));
		return [...all.values()].sort((a, b) => (a.uuid < b.uuid ? -1 : 1));
	}

	// ---------------------------------------------------------------- the player

	/** Someone's own accounts: `main` those they were accepted with, and their requests for others. Without a `main`, none may play. */
	async of(userId: string): Promise<{ main: { uuid: string; name: string }[]; requests: AccountRequest[] }> {
		const { sql, params } = await this.effective(this.core.db);
		const main = await this.core.db.all<{ uuid: string; name: string }>(`SELECT a.mc_uuid AS uuid, a.mc_name AS name FROM ${this.t.applications} a WHERE a.user_id = ? AND ${sql} AND a.mc_uuid IS NOT NULL`, [userId, ...params]);
		return { main: main.map(({ uuid, name }) => ({ uuid, name })), requests: await this.requestsOf(userId) };
	}

	/** Asks for another account by its name. Refused `forbidden` for people who aren't accepted themselves. */
	async request(user: User, name: string): Promise<AccountRequest> {
		const wrong = new Refused('invalid', { key: 'bad-name' });
		if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw wrong;
		const { db, config } = this.core;
		const { sql, params } = await this.effective(db);
		if (await db.get(`SELECT a.id FROM ${this.t.applications} a WHERE a.user_id = ? AND ${sql} LIMIT 1`, [user.id, ...params]) === undefined) throw new Refused('forbidden');
		if (await this.blocks.has(user.id)) throw new Refused('blocked');
		await this.room(db, user.id);
		if (!this.tries.hit(user.id, this.core.now())) throw new Refused('too-many');
		const account = await lookup(config.mojang, name);
		if (account.state === 'unknown') throw wrong;
		if (account.state === 'unreachable') throw new Refused('unreachable');
		const row: AccountRow = { id: randomUUID(), user_id: user.id, user_name: user.name, mc_name: account.name, mc_uuid: account.uuid, status: 'waiting', created: this.core.now(), decided_at: null };
		if ((await this.accepted()).some((p) => p.uuid === account.uuid)) throw new Refused('active');
		await db.tx(async (tx) => {
			// One request of a person after the other, so two at once can't both find room.
			await tx.get(`SELECT id FROM ${this.core.t.users} WHERE id = ?${lock(tx)}`, [user.id]);
			await this.room(tx, user.id);
			if (await tx.get(`SELECT id FROM ${this.t.accounts} WHERE user_id = ? AND mc_uuid = ? AND active = 1`, [user.id, account.uuid]) !== undefined) throw new Refused('active');
			await tx.run(`INSERT INTO ${this.t.accounts} (id, user_id, user_name, mc_name, mc_uuid, status, created, active) VALUES (?, ?, ?, ?, ?, 'waiting', ?, 1)`, [row.id, row.user_id, row.user_name, row.mc_name, row.mc_uuid, row.created]);
		});
		return toRequest(row);
	}

	private async room(db: Db, userId: string): Promise<void> {
		const used = await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${this.t.accounts} WHERE user_id = ? AND active = 1`, [userId]);
		if (Number(used?.n ?? 0) >= MAX_ACCOUNTS) throw new Refused('too-many');
	}

	/** Someone's requests, newest first. Refused ones stay for a month, so they can see it. */
	async requestsOf(userId: string): Promise<AccountRequest[]> {
		return (await this.core.db.all<AccountRow>(`SELECT * FROM ${this.t.accounts} WHERE user_id = ? ORDER BY created DESC`, [userId])).map(toRequest);
	}

	/** Takes back one's own request, or gives up an allowed account. */
	async cancel(user: User, id: string): Promise<void> {
		await this.core.db.tx(async (db) => {
			if ((await db.run(`DELETE FROM ${this.t.accounts} WHERE id = ? AND user_id = ?`, [id, user.id])).changes !== 1) throw new Refused('not-found');
			await this.core.jobs.cancel(db, id, 'all');
		});
	}

	// ---------------------------------------------------------------- staff

	/** Requests that wait (oldest first) and accounts that are allowed. */
	async requests(user: User): Promise<{ waiting: StaffRequest[]; allowed: StaffRequest[] }> {
		need(user, 'decide');
		const list = async (status: RequestStatus) => {
			const rows = await this.core.db.all<AccountRow>(`SELECT * FROM ${this.t.accounts} WHERE status = ? ORDER BY created LIMIT 200`, [status]);
			return Promise.all(rows.map(async (row): Promise<StaffRequest> => {
				const main = await this.core.db.get<{ id: string; mc_name: string | null }>(`SELECT id, mc_name FROM ${this.t.applications} WHERE user_id = ? AND status = 'accepted' ORDER BY created DESC LIMIT 1`, [row.user_id]);
				return { ...toRequest(row), by: row.user_name, main: main?.mc_name ?? null, application: main?.id ?? null, own: row.user_id === user.id };
			}));
		};
		return { waiting: await list('waiting'), allowed: await list('allowed') };
	}

	async decide(user: User, id: string, allow: boolean): Promise<void> {
		await this.change(user, id, 'waiting', allow ? 'allowed' : 'refused', async (db, row) => {
			// Someone else may have got this account in the meantime.
			if (allow && (await this.accepted(db)).some((p) => p.uuid === row.mc_uuid)) throw new Refused('conflict');
		});
	}

	/** Takes an allowed account off the whitelist again. */
	async takeBack(user: User, id: string): Promise<void> {
		await this.change(user, id, 'allowed', 'taken');
	}

	private async change(user: User, id: string, from: RequestStatus, to: RequestStatus, check?: (db: Db, row: AccountRow) => Promise<void>): Promise<void> {
		need(user, 'decide');
		await this.core.db.tx(async (db) => {
			const row = await db.get<AccountRow>(`SELECT * FROM ${this.t.accounts} WHERE id = ?${lock(db)}`, [id]);
			if (row === undefined) throw new Refused('not-found');
			if (row.user_id === user.id) throw new Refused('own');
			if (row.status !== from) throw new Refused('conflict');
			await check?.(db, row);
			const now = this.core.now();
			await db.run(`UPDATE ${this.t.accounts} SET status = ?, decided_at = ?, active = ? WHERE id = ?`, [to, now, to === 'allowed' ? 1 : null, id]);
			await this.core.jobs.cancel(db, id, 'all');
			await this.core.jobs.add(db, TOLD, id, {}, now);
			// Without whose it is: the history stays for a year, also after the player deleted their account.
			await this.core.log(db, user, `account.${to}`, id, row.mc_name);
		});
	}

	private async tell(id: string): Promise<void> {
		const row = await this.core.db.get<AccountRow & { lang: Lang }>(`SELECT s.*, u.lang FROM ${this.t.accounts} s JOIN ${this.core.t.users} u ON u.id = s.user_id WHERE s.id = ?`, [id]);
		if (row === undefined || row.status === 'waiting' || !this.core.discord.bot) return;
		await this.core.discord.message(row.user_id, say(row.lang, `letter.account.${row.status}`, { name: row.mc_name }));
	}
}
