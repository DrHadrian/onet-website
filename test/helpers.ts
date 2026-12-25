import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { Fake, snowflake } from '../scripts/fake.ts';
import type { Lang } from '../src/lib/lang.ts';
import type { User } from '../src/lib/server/core/accounts.ts';
import { readConfig } from '../src/lib/server/core/config.ts';
import { Refused, type Code } from '../src/lib/server/core/errors.ts';
import { Site, type Options } from '../src/lib/server/site.ts';

/** Shared by the site and the pretend oStats plugin. */
export const SECRET = 'test-secret-0123456789-abcdefghijklmnop';
export const DAY = 86_400_000;
export const MINUTE = 60_000;
export const START = Date.UTC(2027, 0, 10, 11, 0, 0);
export const OWNER = snowflake(START - 2000 * DAY, 1);
export const MOD = snowflake(START - 1500 * DAY, 2);
export const HELPER = snowflake(START - 1400 * DAY, 3);
export const PLAYER = snowflake(START - 400 * DAY, 4);
export const NEWBIE = snowflake(START - 5 * DAY, 5);
export const [ROLE_MOD, ROLE_SUP, ROLE_PLAYER] = ['900000000000000001', '900000000000000002', '900000000000000003'];

/** Every test with a database runs on SQLite and, when TEST_MARIADB is set (CI), on a real MariaDB. */
export const BACKENDS: { name: string; url: (folder: string) => string }[] = [
	{ name: 'SQLite', url: (folder) => `sqlite:${join(folder, 'test.db')}` },
	...(process.env.TEST_MARIADB ? [{ name: 'MariaDB', url: () => process.env.TEST_MARIADB! }] : [])
];

/** A whole site without web pages: pretend services, a clock to turn, and people to act as. */
export interface World {
	site: Site; fake: Fake; clock: { now: number }; folder: string;
	/** Someone logged in on the website now. */
	as(id: string, lang?: Lang): Promise<User>;
	close(): Promise<void>;
}

export async function world(url: (folder: string) => string, env: Record<string, string> = {}, options: Options = {}): Promise<World> {
	const folder = mkdtempSync(join(tmpdir(), 'onet-test-'));
	const fake = new Fake();
	const base = await fake.start();
	for (const [id, name, roles] of [[OWNER, 'Adrian', []], [MOD, 'Mika', [ROLE_MOD]], [HELPER, 'Sanne', [ROLE_SUP]], [PLAYER, 'Lune', []], [NEWBIE, 'Kite', []]] as [string, string, string[]][]) fake.users.set(id, { id, name, roles });
	const clock = { now: START };
	const settings = { OSTATS_SECRET: SECRET, ...fake.settings(base), DATABASE_URL: url(folder), DATABASE_PREFIX: `t${randomBytes(4).toString('hex')}_`, DATA_DIR: folder, OWNER_IDS: OWNER, ORIGIN: 'https://o-net.example', ...env };
	const config = readConfig(settings);
	const site = await Site.open(config, { now: () => clock.now, env: settings, ...options });
	const { core } = site;
	return {
		site, fake, clock, folder,
		as: async (id, lang = 'en') => (await core.accounts.session(await core.accounts.signIn(fake.users.get(id)!, lang), 'web'))!,
		close: async () => {
			if (core.db.dialect === 'mysql') {
				const tables = await core.db.all<{ name: string }>('SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name LIKE ?', [`${config.database.prefix.replaceAll('_', '\\_')}%`]);
				for (const { name } of tables) await core.db.run(`DROP TABLE IF EXISTS ${name}`);
			}
			await core.db.close();
			fake.stop();
			rmSync(folder, { recursive: true, force: true });
		}
	};
}

export const refused = (code: Code) => (error: unknown) => { assert.ok(error instanceof Refused, String(error)); assert.equal(error.code, code); return true; };
