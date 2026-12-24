/** Tables. The same columns in SQLite and MySQL/MariaDB; times are milliseconds since 1970. */
import type { Db } from './db.ts';

export interface Kinds { id: string; big: string; user: string }
export interface Schema<Name extends string> {
	/** Raise it with every change, and add the step from the version before to `steps`. */
	version: number;
	/** Columns of each table, for a new database. */
	tables: (kinds: Kinds, t: Record<Name, string>) => Record<Name, string>;
	indexes?: [table: Name, columns: string][];
	/** `steps[2]` brings version 1 to version 2. */
	steps?: Record<number, (db: Db, t: Record<Name, string>) => Promise<void>>;
}

/** The names of an area's tables: `<prefix><area>_<table>`. */
export function named<Name extends string>(prefix: string, area: string, names: readonly Name[]): Record<Name, string> {
	return Object.fromEntries(names.map((name) => [name, `${prefix}${area}_${name}`])) as Record<Name, string>;
}

/** Makes or updates the tables of one area. Its version is in a table all areas share. */
export async function migrate<Name extends string>(db: Db, prefix: string, area: string, schema: Schema<Name>, t: Record<Name, string>): Promise<void> {
	const mysql = db.dialect === 'mysql';
	const end = mysql ? 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin' : '';
	const versions = `${prefix}versions`;
	await db.run(`CREATE TABLE IF NOT EXISTS ${versions} (area VARCHAR(20) NOT NULL PRIMARY KEY, version INTEGER NOT NULL) ${end}`);
	const row = await db.get<{ version: number }>(`SELECT version FROM ${versions} WHERE area = ?`, [area]);
	if (row !== undefined && Number(row.version) > schema.version) throw new Error(`the database was set up by a newer version of the website (${area}: ${row.version}); update the website`);
	if (row !== undefined) {
		for (let next = Number(row.version) + 1; next <= schema.version; next++) {
			await schema.steps![next](db, t);
			await db.run(`UPDATE ${versions} SET version = ? WHERE area = ?`, [next, area]);
		}
		return;
	}
	const kinds = { id: mysql ? 'BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT', big: mysql ? 'MEDIUMTEXT' : 'TEXT', user: 'VARCHAR(22) NOT NULL' };
	for (const [name, columns] of Object.entries<string>(schema.tables(kinds, t))) await db.run(`CREATE TABLE IF NOT EXISTS ${t[name as Name]} (${columns}) ${end}`);
	for (const [i, [table, columns]] of (schema.indexes ?? []).entries()) {
		// A first start that was interrupted may have made some of them already.
		await db.run(`CREATE INDEX ${t[table]}_i${i} ON ${t[table]} (${columns})`).catch((e: unknown) => { if (!/exists|duplicate/i.test(String(e))) throw e; });
	}
	await db.run(`INSERT INTO ${versions} (area, version) VALUES (?, ?)`, [area, schema.version]);
}

/** An insert that updates the row when one with these keys is there. */
export function upsert(db: Db, table: string, columns: string[], keys: string[]): string {
	const rest = columns.filter((c) => !keys.includes(c));
	const insert = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
	return db.dialect === 'sqlite'
		? `${insert} ON CONFLICT(${keys.join(', ')}) DO UPDATE SET ${rest.map((c) => `${c} = excluded.${c}`).join(', ')}`
		: `${insert} ON DUPLICATE KEY UPDATE ${rest.map((c) => `${c} = VALUES(${c})`).join(', ')}`;
}

/** Locks the rows a transaction read until it ends. SQLite has one writer at a time anyway. */
export const lock = (db: Db): string => (db.dialect === 'mysql' ? ' FOR UPDATE' : '');
