/**
 * Starts the built site with made-up data and pretend services, to click through: `npm run build`, then `npm run demo`.
 * `npm run demo -- phone` also lets the other devices in your home network in.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { builds } from './demo-builds.ts';
import { documents, play, STAR } from './demo-stats.ts';
import { UNDO } from '../src/lib/server/applications/index.ts';
import { readConfig } from '../src/lib/server/core/config.ts';
import { Site } from '../src/lib/server/site.ts';
import type { Content } from '../src/lib/server/content/index.ts';
import type { User } from '../src/lib/server/core/accounts.ts';
import { Fake, snowflake } from './fake.ts';
import { Plugin } from './plugin.ts';

if (!existsSync('build/index.js')) {
	console.error('Build the site first: npm run build');
	process.exit(1);
}
const DAY = 86_400_000;
const port = Number(process.env.PORT) || 3000;
const phone = process.argv.includes('phone');
/** This computer's address in the home network; not that of a virtual machine or a VPN. */
const address = !phone ? 'localhost' : process.env.DEMO_ADDRESS ?? Object.entries(networkInterfaces()).filter(([name]) => !/vethernet|wsl|docker|virtual|vmware|vbox|tailscale|zerotier|^(tun|br-|veth)/i.test(name))
	.flatMap(([, list]) => list ?? []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address).sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')))[0];
if (address === undefined) {
	console.error('This computer is in no network. Set DEMO_ADDRESS to its address, or leave out "phone".');
	process.exit(1);
}
const host = phone ? '0.0.0.0' : '127.0.0.1';
const fake = new Fake();
// A fixed port, so a phone can reach the pretend Discord too.
const services = await fake.start(port + 1, host).catch((error: Error) => { console.error(`Port ${port + 1} is needed for the pretend Discord: ${error.message}`); process.exit(1); });
const owner = snowflake(Date.now() - 2000 * DAY, 1);
fake.users.set(owner, { id: owner, name: 'Adrian', roles: [], note: 'the owner' });
const player = snowflake(Date.now() - 500 * DAY, 2);
fake.users.set(player, { id: player, name: 'Lune', roles: [], note: 'a player who hasn’t applied' });
fake.accounts.set('Hollow', '6').set('Hollow_alt', '7');

const folder = mkdtempSync(join(tmpdir(), 'onet-demo-'));
const SITE = `http://${address}:${port}`;
const DISCORD = `http://${address}:${port + 1}`;
const SECRET = 'only-for-the-demo-0123456789-abcdefghijklmnop';
// The made-up players have no heads; the plain tiles show.
const env = { ...process.env, ...fake.settings(services), DISCORD_AUTHORIZE: `${DISCORD}/authorize`, ORIGIN: SITE, HOST: host, PORT: String(port), DEMO: '1', NETWORK_TOKEN: 'demo-network-token-0123456789abcdef', OWNER_IDS: owner, OSTATS_SECRET: SECRET, DATABASE_URL: `sqlite:${join(folder, 'demo.db')}`, DATABASE_PREFIX: '', DATA_DIR: folder };

await fill();
// Only now: filling the demo needs nothing but its own made-up players.
const { mojang, skins } = readConfig({});
fake.real = { mojang, ...skins };
const site = spawn(process.execPath, ['start.mjs'], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => site.kill());
site.on('exit', (code) => { fake.stop(); rmSync(folder, { recursive: true, force: true }); process.exit(code ?? 0); });

/** Waits until the site answers, then plays the game server for as long as the demo runs. */
async function gameServer(): Promise<void> {
	while (!await fetch(`${SITE}/api/health`).then((r) => r.ok, () => false)) await new Promise((r) => setTimeout(r, 200));
	const plugin = new Plugin(SITE, SECRET);
	await plugin.full(documents());
	fake.gameLink = () => `${SITE}/login#t=${plugin.link(STAR)}`;
	setInterval(() => { play(plugin).catch((error: Error) => console.error('The pretend game server failed:', error.message)); }, 3_000);
}
await gameServer();
console.log(`${phone ? `On this computer and on a phone in the same Wi-Fi: open ${SITE}. If Windows asks, allow private networks.` : `Open ${SITE}.`} Logging in asks who you want to be; nothing is sent to the real Discord.\n${DISCORD}/game-link does what a click on the link of /profile link does in the game, for ${STAR.name}.\nEvery player and number in the stats is made up. All parts of the kit are at ${SITE}/kit.`);

/** Made-up data, written with the site's own logic. */
async function fill(): Promise<void> {
	// It all happened during the last two days.
	let clock = Date.now() - 2 * DAY;
	const open = await Site.open(readConfig(env), { env, now: () => clock });
	const login = async (id: string) => (await open.core.accounts.session(await open.core.accounts.signIn(fake.users.get(id)!, 'en'), 'web'))!;
	const area = open.applications!;
	const { forms, sending, review } = area;
	const form = (await forms.all())[0];
	await forms.open(await login(owner), form.id, true);
	// The first one is accepted already and asks for a second account; the others wait.
	const people: [name: string, age: number, discordDays: number, plans: string][] = [
		['Hollow', 21, 800, 'Playing with the friends I found here, and lots of trains.'],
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
		const application = await sending.send(await login(id), current);
		clock += 5 * 3_600_000;
		if (name !== 'Hollow') continue;
		await review.vote(await login(owner), application, 'accept');
		clock += UNDO;
		await area.whitelist.request(await login(id), 'Hollow_alt');
	}
	await texts(open.content!, await login(owner));
	await open.core.db.close();
}

/** What staff would write under Content, so every page has something to show. None of it is a real rule or a real text. */
async function texts(content: Content, user: User): Promise<void> {
	const line = (en: string, de: string) => ({ en, de });
	const parts: Parameters<Content['save']>[1][] = ['about', 'events', 'team', 'questions', 'rules', 'imprint', 'privacy', 'launch'];
	const values: Record<string, unknown> = {
		about: { title: line('What M4U is', 'Was M4U ist'), body: line('This text is only in the demo. Staff write the real one under Content.\n\n- close to vanilla\n- one world for everyone', 'Diesen Text gibt es nur in der Demo. Das Team schreibt den echten unter „Inhalte“.\n\n- nah an Vanilla\n- eine Welt für alle') },
		events: { title: line('Seasons and events', 'Seasons und Events'), items: [{ title: line('Dragon Night', 'Dragon Night'), body: line('An example of an event.', 'Ein Beispiel für ein Event.'), day: '2027-10-31' }] },
		team: { title: line('Team', 'Team'), items: ['Hollow', 'mossbeard', 'Opaline'].map((name) => ({ player: { name }, role: line('Developer', 'Entwicklung') })) },
		questions: { title: line('Questions', 'Fragen'), items: [{ title: line('Can I play on Bedrock?', 'Kann ich mit Bedrock spielen?'), body: line('No, M4U is for Java Edition.', 'Nein, M4U ist für die Java Edition.') }] },
		rules: { intro: line('These rules are only examples for the demo.', 'Diese Regeln sind nur Beispiele für die Demo.'), items: [
			{ title: line('Be kind', 'Sei freundlich'), body: line('Talk to others the way you want them to talk to you.', 'Rede mit anderen so, wie du möchtest, dass sie mit dir reden.') },
			{ title: line('No cheats', 'Keine Cheats'), body: line('Nothing that gives you an advantage others don’t have.', 'Nichts, was dir einen Vorteil gibt, den andere nicht haben.') },
			{ title: line('Leave the builds of others alone', 'Lass die Bauwerke anderer in Ruhe'), body: line('Also when nobody seems to use them.', 'Auch wenn sie niemand zu nutzen scheint.') }
		] },
		imprint: { body: line('Only in the demo.', 'Nur in der Demo.') }, privacy: { body: line('Only in the demo.', 'Nur in der Demo.') },
		launch: { at: '2027-06-01T18:00', discord: 'https://discord.com/invite/example', address: 'play.o-net.live' }
	};
	for (const id of parts) await content.save(user, id, 0, values[id]);
	// For the modpack's menu: a name Markdown would change, one of 16 characters, and none.
	const items = [];
	for (const [i, picture] of (await Promise.all(builds())).entries()) items.push({ picture: (await content.addPicture(user, picture)).id, builder: { name: ['_Steve_', 'Sixteen_Letters_', ''][i] }, agreed: '2026-12-01' });
	await content.save(user, 'menu', 0, { items });
}
