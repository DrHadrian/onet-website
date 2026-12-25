/** Starts the built site with made-up data and pretend services, to click through: `npm run build`, then `npm run demo`. */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { documents, play } from './demo-stats.ts';
import { readConfig } from '../src/lib/server/core/config.ts';
import { Site } from '../src/lib/server/site.ts';
import { Fake, snowflake } from './fake.ts';
import { Plugin } from './plugin.ts';

if (!existsSync('build/index.js')) {
	console.error('Build the site first: npm run build');
	process.exit(1);
}
const DAY = 86_400_000;
const port = Number(process.env.PORT) || 3000;
const fake = new Fake();
// A fixed port, so a phone on a USB cable can reach the pretend Discord too.
const services = await fake.start(port + 1).catch((error: Error) => { console.error(`Port ${port + 1} is needed for the pretend Discord: ${error.message}`); process.exit(1); });
const owner = snowflake(Date.now() - 2000 * DAY, 1);
fake.users.set(owner, { id: owner, name: 'Adrian', roles: [], note: 'the owner' });
const player = snowflake(Date.now() - 500 * DAY, 2);
fake.users.set(player, { id: player, name: 'Lune', roles: [], note: 'a player' });

const folder = mkdtempSync(join(tmpdir(), 'onet-demo-'));
const SITE = `http://localhost:${port}`;
const SECRET = 'only-for-the-demo-0123456789-abcdefghijklmnop';
// Real heads for the demo's made-up players don't exist; the plain tiles show.
const env = { ...process.env, ...fake.settings(services), ORIGIN: SITE, HOST: '127.0.0.1', PORT: String(port), DEMO: '1', DISCORD_INVITE: 'https://discord.com/invite/example', OWNER_IDS: owner, OSTATS_SECRET: SECRET, DATABASE_URL: `sqlite:${join(folder, 'demo.db')}`, DATABASE_PREFIX: '', DATA_DIR: folder };

await fill();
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

/** Made-up data, written with the site's own logic. */
async function fill(): Promise<void> {
	const open = await Site.open(readConfig(env), { env });
	const login = async (id: string) => (await open.core.accounts.session(await open.core.accounts.signIn(fake.users.get(id)!, 'en'), 'web'))!;
	const { forms, sending } = open.applications!;
	const form = (await forms.all())[0];
	await forms.open(await login(owner), form.id, true);
	const people: [name: string, age: number, discordDays: number, plans: string][] = [
		['Lunevik', 17, 9, 'Build a harbour town with two friends. We want shops at the docks and a boat line to spawn.'],
		['mossbeard', 22, 900, 'A quiet farm in the hills, and helping with the community storage.'],
		['Fernweh_', 19, 400, 'Explore every biome and draw a map of it for the others.'],
		['kitebox', 16, 700, 'Redstone. I would love to build a sorting system for everyone.'],
		['Opaline', 20, 1200, 'Building a library with books that players wrote themselves.']
	];
	for (const [i, [name, age, days, plans]] of people.entries()) {
		const id = snowflake(Date.now() - days * DAY, i + 10);
		fake.users.set(id, { id, name, roles: [], note: 'has applied' });
		const current = await forms.get('id', form.id);
		await sending.saveDraft(id, current, { minecraft: name, age, plans, before: 'no', banned: 'no', agree: true });
		await sending.send(await login(id), current);
	}
	await open.core.db.close();
}
