/** Starts the built site with made-up data and pretend services, to click through: `npm run build`, then `npm run demo`. */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { documents, play } from './demo-stats.ts';
import { Fake, snowflake } from './fake.ts';
import { Plugin } from './plugin.ts';

if (!existsSync('build/index.js')) {
	console.error('Build the site first: npm run build');
	process.exit(1);
}
const DAY = 86_400_000;
const fake = new Fake();
// A fixed port, so a phone on a USB cable can reach the pretend Discord too.
const services = await fake.start(3001).catch((error: Error) => { console.error(`Port 3001 is needed for the pretend Discord: ${error.message}`); process.exit(1); });
const owner = snowflake(Date.now() - 2000 * DAY, 1);
fake.users.set(owner, { id: owner, name: 'Adrian', roles: [], note: 'the owner' });
const player = snowflake(Date.now() - 500 * DAY, 2);
fake.users.set(player, { id: player, name: 'Lune', roles: [], note: 'a player' });

const folder = mkdtempSync(join(tmpdir(), 'onet-demo-'));
const SITE = 'http://localhost:3000';
const SECRET = 'only-for-the-demo-0123456789-abcdefghijklmnop';
// Real heads for the demo's made-up players don't exist; the plain tiles show.
const env = { ...process.env, ...fake.settings(services), ORIGIN: SITE, HOST: '127.0.0.1', PORT: '3000', DEMO: '1', OWNER_IDS: owner, OSTATS_SECRET: SECRET, DATABASE_URL: `sqlite:${join(folder, 'demo.db')}`, DATABASE_PREFIX: '', DATA_DIR: folder };

const site = spawn(process.execPath, ['start.mjs'], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => site.kill());
site.on('exit', (code) => { fake.stop(); rmSync(folder, { recursive: true, force: true }); process.exit(code ?? 0); });

/** Waits until the site answers, then plays the game server for as long as the demo runs. */
async function gameServer(): Promise<void> {
	while (!await fetch(`${SITE}/api/health`).then((r) => r.ok, () => false)) await new Promise((r) => setTimeout(r, 200));
	const plugin = new Plugin(SITE, SECRET);
	await plugin.full(documents());
	setInterval(() => { play(plugin).catch((error: Error) => console.error('The pretend game server failed:', error.message)); }, 3_000);
}
await gameServer();
console.log(`Open ${SITE}. Logging in asks who you want to be; nothing is sent to the real Discord.\nEvery player and number in the stats is made up. All parts of the kit are at ${SITE}/kit.`);
