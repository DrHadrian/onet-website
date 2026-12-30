/**
 * The database behind the website: SQLite (Node's built-in node:sqlite, one file, nothing to set up)
 * or MySQL/MariaDB (mysql2). Only prepared statements with `?` placeholders are used; values never
 * become part of the SQL text. Table names come from a validated prefix.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export type Param = string | number | null;
export type Row = Record<string, unknown>;
export type Dialect = 'sqlite' | 'mysql';

export interface Db {
	readonly dialect: Dialect;
	all<T extends Row = Row>(sql: string, params?: Param[]): Promise<T[]>;
	get<T extends Row = Row>(sql: string, params?: Param[]): Promise<T | undefined>;
	/** Runs a write; `changes` is the number of rows it matched or changed. */
	run(sql: string, params?: Param[]): Promise<{ changes: number }>;
	/** Runs `work` in one transaction: everything or nothing. It may run again when another one was faster, so it only changes the database. */
	tx<T>(work: (db: Db) => Promise<T>): Promise<T>;
	close(): Promise<void>;
}

export interface DatabaseConfig {
	url: string;
	prefix: string;
}

/** Checks DATABASE_URL and DATABASE_PREFIX; throws with a clear message when they are wrong. */
export function databaseConfig(url: string | null, prefix: string | null): DatabaseConfig {
	const config = { url: url ?? 'sqlite:./data/onet.db', prefix: prefix ?? 'onet_' };
	if (!/^[a-z0-9_]{0,24}$/.test(config.prefix)) throw new Error('DATABASE_PREFIX may only use a-z, 0-9 and _ (at most 24 characters)');
	if (!/^(sqlite:|mysql:\/\/|mariadb:\/\/)/.test(config.url)) throw new Error('DATABASE_URL must start with sqlite: or mysql:// (MariaDB too)');
	return config;
}

export async function openDatabase(config: DatabaseConfig): Promise<Db> {
	if (config.url.startsWith('sqlite:')) {
		return openSqlite(config.url.slice('sqlite:'.length));
	}
	return openMysql(config.url.replace(/^mariadb:/, 'mysql:'));
}

// ---------------------------------------------------------------- SQLite

/** Every use waits its turn. Here: one connection, so a transaction never sees another request's statements. */
export class Lock {
	private tail: Promise<unknown> = Promise.resolve();

	run<T>(work: () => Promise<T>): Promise<T> {
		const result = this.tail.then(work, work);
		this.tail = result.catch(() => undefined);
		return result;
	}
}

async function openSqlite(path: string): Promise<Db> {
	// Asked from Node at run time instead of imported: the bundler doesn't know node:sqlite and would warn.
	const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
	const file = path === ':memory:' ? path : resolve(path);
	if (file !== ':memory:') {
		mkdirSync(dirname(file), { recursive: true });
	}
	const connection = new DatabaseSync(file);
	connection.exec('PRAGMA journal_mode = WAL');
	connection.exec('PRAGMA synchronous = NORMAL');
	connection.exec('PRAGMA foreign_keys = ON');
	connection.exec('PRAGMA busy_timeout = 5000');
	const lock = new Lock();

	const direct = (inTx: boolean): Db => ({
		dialect: 'sqlite',
		all: async <T extends Row>(sql: string, params: Param[] = []) => {
			const run = async () => connection.prepare(sql).all(...params) as unknown as T[];
			return inTx ? run() : lock.run(run);
		},
		get: async <T extends Row>(sql: string, params: Param[] = []) => {
			const run = async () => connection.prepare(sql).get(...params) as unknown as T | undefined;
			return inTx ? run() : lock.run(run);
		},
		run: async (sql: string, params: Param[] = []) => {
			const run = async () => ({ changes: Number(connection.prepare(sql).run(...params).changes) });
			return inTx ? run() : lock.run(run);
		},
		tx: async <T>(work: (db: Db) => Promise<T>) => {
			if (inTx) {
				return work(inner);
			}
			return lock.run(async () => {
				connection.exec('BEGIN IMMEDIATE');
				try {
					const result = await work(inner);
					connection.exec('COMMIT');
					return result;
				} catch (error) {
					connection.exec('ROLLBACK');
					throw error;
				}
			});
		},
		close: async () => {
			await lock.run(async () => connection.close());
		}
	});
	const inner = direct(true);
	return direct(false);
}

// ---------------------------------------------------------------- MySQL / MariaDB

interface MysqlResult {
	affectedRows?: number;
}

/** Another transaction was faster: the row changed since it was read (1020), or both waited for each other (1213). */
const OVERTAKEN = new Set([1020, 1213]);
const ATTEMPTS = 5;

async function openMysql(url: string): Promise<Db> {
	const { createPool } = await import('mysql2/promise');
	const pool = createPool({
		uri: url,
		connectionLimit: 10,
		charset: 'utf8mb4',
		// Numbers stay numbers; nothing is ever sent as more than one statement.
		multipleStatements: false,
		supportBigNumbers: true,
		bigNumberStrings: false,
		dateStrings: true
	});
	type Executor = { execute: (sql: string, params: Param[]) => Promise<[unknown, unknown]> };

	const over = (executor: Executor, inTx: boolean): Db => ({
		dialect: 'mysql',
		all: async <T extends Row>(sql: string, params: Param[] = []) => {
			const [rows] = await executor.execute(sql, params);
			return rows as unknown as T[];
		},
		get: async <T extends Row>(sql: string, params: Param[] = []): Promise<T | undefined> => {
			const [rows] = await executor.execute(sql, params);
			return (rows as unknown as T[])[0];
		},
		run: async (sql: string, params: Param[] = []) => {
			const [result] = await executor.execute(sql, params);
			return { changes: Number((result as MysqlResult).affectedRows ?? 0) };
		},
		tx: async <T>(work: (db: Db) => Promise<T>) => {
			if (inTx) {
				return work(over(executor, true));
			}
			for (let attempt = 1; ; attempt++) {
				const connection = await pool.getConnection();
				try {
					await connection.beginTransaction();
					const result = await work(over(connection as unknown as Executor, true));
					await connection.commit();
					return result;
				} catch (error) {
					await connection.rollback().catch(() => undefined);
					if (attempt === ATTEMPTS || !OVERTAKEN.has((error as { errno?: number }).errno ?? 0)) throw error;
				} finally {
					connection.release();
				}
			}
		},
		close: async () => {
			await pool.end();
		}
	});
	const db = over(pool as unknown as Executor, false);
	await db.get('SELECT 1 AS ok'); // fails early with a clear error when the database can't be reached
	return db;
}
