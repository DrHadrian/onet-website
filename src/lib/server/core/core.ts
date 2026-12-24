/** What every area of the website uses: database, people, logins, rights, jobs, history. It knows no area. */
import { Accounts, need, type User } from './accounts.ts';
import type { Config } from './config.ts';
import { openDatabase, type Db } from './db.ts';
import { Discord } from './discord.ts';
import { Jobs } from './jobs.ts';
import { Players } from './players.ts';
import { migrate, named, upsert, type Schema } from './schema.ts';

const YEAR = 365 * 86_400_000;
const NAMES = ['meta', 'users', 'sessions', 'minecraft', 'moved', 'jobs', 'history'] as const;
type Name = (typeof NAMES)[number];

const schema: Schema<Name> = {
	version: 1,
	tables: ({ id, big, user }) => ({
		meta: `name VARCHAR(64) NOT NULL PRIMARY KEY, value ${big} NOT NULL`,
		users: `id VARCHAR(22) NOT NULL PRIMARY KEY, name VARCHAR(64) NOT NULL, lang VARCHAR(2) NOT NULL, roles ${big} NOT NULL, roles_at BIGINT NOT NULL, created BIGINT NOT NULL, seen BIGINT NOT NULL`,
		sessions: `id_hash CHAR(64) NOT NULL PRIMARY KEY, user_id ${user}, kind VARCHAR(8) NOT NULL, device VARCHAR(80) NOT NULL, created BIGINT NOT NULL, renewed BIGINT NOT NULL, expires BIGINT NOT NULL`,
		minecraft: `uuid CHAR(36) NOT NULL PRIMARY KEY, name VARCHAR(32) NOT NULL, user_id ${user}, linked BIGINT NOT NULL`,
		moved: `uuid CHAR(36) NOT NULL, user_id ${user}, name VARCHAR(32) NOT NULL, at BIGINT NOT NULL, PRIMARY KEY (uuid, user_id)`,
		jobs: `id ${id}, kind VARCHAR(24) NOT NULL, subject VARCHAR(36) NULL, payload ${big} NOT NULL, due BIGINT NOT NULL, attempts INTEGER NOT NULL, state VARCHAR(8) NOT NULL, error VARCHAR(200) NULL`,
		history: `id ${id}, at BIGINT NOT NULL, user_id ${user}, user_name VARCHAR(64) NOT NULL, action VARCHAR(40) NOT NULL, target VARCHAR(64) NOT NULL, detail VARCHAR(300) NOT NULL`
	}),
	indexes: [['sessions', 'user_id'], ['sessions', 'expires'], ['minecraft', 'user_id'], ['jobs', 'state, due'], ['jobs', 'subject'], ['history', 'at']]
};

/** One connection on the settings page: works, isn't set up, or doesn't answer. Its words are the text `health.<name>`. */
export interface Health { name: string; state: 'ok' | 'off' | 'bad' }

/** What an area tells the core, so the core can look after people without knowing the area. */
export interface Area {
	/** Also the key of its part in someone's downloaded data. */
	readonly name: string;
	/** Everything the area keeps about someone, for their download. */
	exportOf?(userId: string): Promise<unknown>;
	/** Deletes everything about someone. */
	forget?(userId: string): Promise<void>;
	/** Whether the area still needs someone who hasn't been here for a while. */
	needs?(userId: string): Promise<boolean>;
	sessionEnded?(key: string): Promise<void>;
	/** Deletes what is past its time; about once an hour. */
	tidy?(): Promise<void>;
	/** Whether the site shows this player's head to this visitor. */
	showsHead?(uuid: string, visitor: User | null): Promise<boolean>;
	/** Its lines on the settings page. */
	health?(): Promise<Health[]>;
}

export class Core {
	readonly db: Db;
	readonly config: Config;
	readonly t: Record<Name, string>;
	readonly now: () => number;
	readonly discord: Discord;
	readonly accounts: Accounts;
	readonly players: Players;
	readonly jobs: Jobs;
	readonly areas: Area[] = [];

	private constructor(db: Db, config: Config, now: () => number) {
		this.db = db;
		this.config = config;
		this.now = now;
		this.t = named(config.database.prefix, 'core', NAMES);
		this.discord = new Discord(config.discord);
		this.accounts = new Accounts(this);
		this.players = new Players(this);
		this.jobs = new Jobs(this);
	}

	static async open(config: Config, now: () => number = Date.now): Promise<Core> {
		const db = await openDatabase(config.database);
		try {
			const core = new Core(db, config, now);
			await migrate(db, config.database.prefix, 'core', schema, core.t);
			return core;
		} catch (error) {
			// Open connections would keep a process alive that failed to start.
			await db.close().catch(() => undefined);
			throw error;
		}
	}

	async meta(name: string, db: Db = this.db): Promise<string | null> {
		return (await db.get<{ value: string }>(`SELECT value FROM ${this.t.meta} WHERE name = ?`, [name]))?.value ?? null;
	}
	async setMeta(name: string, value: string, db: Db = this.db): Promise<void> {
		await db.run(upsert(db, this.t.meta, ['name', 'value'], ['name']), [name, value]);
	}

	/** Writes down what staff did. Kept for a year. */
	async log(db: Db, user: { id: string; name: string }, action: string, target: string, detail = ''): Promise<void> {
		await db.run(`INSERT INTO ${this.t.history} (at, user_id, user_name, action, target, detail) VALUES (?, ?, ?, ?, ?, ?)`, [this.now(), user.id, user.name, action, target.slice(0, 64), detail.slice(0, 300)]);
	}
	async history(user: User): Promise<{ at: number; name: string; action: string; target: string; detail: string }[]> {
		need(user, 'settings');
		return (await this.db.all<{ at: number; user_name: string; action: string; target: string; detail: string }>(`SELECT * FROM ${this.t.history} ORDER BY id DESC LIMIT 100`))
			.map((h) => ({ at: Number(h.at), name: h.user_name, action: h.action, target: h.target, detail: h.detail }));
	}

	/** Which connections work, for the settings page: the core's own, then every area's. */
	async health(user: User): Promise<Health[]> {
		need(user, 'settings');
		const { discord, config } = this;
		const bot = !discord.bot ? 'off' : await discord.guildRoles().then(() => 'ok' as const, () => 'bad' as const);
		const own: Health[] = [{ name: 'origin', state: config.origin === null ? 'off' : 'ok' }, { name: 'login', state: discord.login ? 'ok' : 'off' }, { name: 'bot', state: bot }];
		return [...own, ...(await Promise.all(this.areas.map((area) => area.health?.() ?? []))).flat()];
	}

	async tidy(): Promise<void> {
		for (const area of this.areas) await area.tidy?.();
		await this.accounts.tidy();
		await this.players.tidy();
		await this.db.run(`DELETE FROM ${this.t.history} WHERE at < ?`, [this.now() - YEAR]);
		await this.db.run(`DELETE FROM ${this.t.jobs} WHERE state = 'failed' AND due < ?`, [this.now() - YEAR]);
	}
}
