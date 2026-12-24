/** The stats as a visitor sees them, filled the way the oStats plugin does it. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import sharp from 'sharp';
import { documents } from '../../scripts/demo-stats.ts';
import { snowflake } from '../../scripts/fake.ts';
import { Plugin, type Doc } from '../../scripts/plugin.ts';
import { lookOver, shot, Site } from './site.ts';

const OWNER = snowflake(Date.now() - 2000 * 86_400_000, 1);
const SECRET = 'e2e-secret-0123456789-abcdefghijklmnop';
const folder = mkdtempSync(join(tmpdir(), 'onet-stats-'));
const database = (name: string) => ({ DATABASE_URL: process.env.E2E_DATABASE ?? `sqlite:${join(folder, `${name}.db`)}`, DATABASE_PREFIX: `s${name}${Date.now().toString(36)}_`, DATA_DIR: folder });

/** The demo's players, the leader of the week with the longest name there can be. */
const LONG = 'W'.repeat(32);
type Boards = { periods: Record<string, { name: string; uuid: string }[]> };
const leader = (documents().find((d) => d.id === 'playtime.active')!.doc as unknown as Boards).periods.week[0].name;
const docs = JSON.parse(JSON.stringify(documents()).replaceAll(`"${leader}"`, `"${LONG}"`)) as Doc[];
const AMBER = docs.find((d) => d.kind === 'player' && d.doc.name === 'Amber_craft')!.id;
const HIDDEN = (docs.filter((d) => d.kind === 'board') as unknown as { doc: Boards }[]).flatMap((d) => Object.values(d.doc.periods).flat()).find((p) => p.name === 'MangroveOtter')!.uuid;

/** A pretend skin service. */
const asked: string[] = [];
let head: Buffer;
let picture: Buffer;
const skins = createServer((request, response) => { asked.push(request.url!); response.writeHead(200, { 'content-type': 'image/png' }).end(request.url!.startsWith('/head') ? head : picture); });
let site: Site;
let plugin: Plugin;

before(async () => {
	const paint = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: 'teal' } }).png().toBuffer();
	[head, picture] = [await paint(48, 48), await paint(108, 240)];
	await new Promise<void>((done) => { skins.listen(0, '127.0.0.1', done); });
	const service = `http://127.0.0.1:${(skins.address() as AddressInfo).port}`;
	site = new Site(3230, { OWNER_IDS: OWNER, ...database('full'), OSTATS_SECRET: SECRET, HEAD_URL: `${service}/head/{uuid}/{size}`, BODY_URL: `${service}/body/{uuid}` });
	// The server is open, so nothing says that counting hasn't started.
	await site.prepare(async ({ core, content }) => {
		const owner = (await core.accounts.session(await core.accounts.signIn({ id: OWNER, name: 'Adrian' }, 'en'), 'web'))!;
		await content!.save(owner, 'launch', 0, { at: '2026-01-01T18:00', discord: '', address: '' });
	});
	await site.start();
	plugin = new Plugin(site.base, SECRET);
	await plugin.full(docs);
});
after(async () => {
	const stopped = await site.stop();
	skins.close();
	rmSync(folder, { recursive: true, force: true });
	assert.ok(stopped, 'the server stops when asked');
	assert.deepEqual(site.problems, []);
});

const PAGES: Record<string, string> = {
	start: '/stats', boards: '/stats/leaderboards', board: '/stats/leaderboards/playtime.active', 'board-fewest': '/stats/leaderboards/combat.deaths', 'board-all-time': '/stats/leaderboards/explore.biomes', 'board-unknown': '/stats/leaderboards/nonsense',
	profile: '/stats/players/Amber_craft', 'profile-long': `/stats/players/${LONG}?period=week&all=1`, 'profile-private': '/stats/players/MangroveOtter', 'profile-unknown': '/stats/players/Nobody',
	compare: '/stats/compare', compared: `/stats/compare?a=Amber_craft&b=${LONG}`, 'compare-private': '/stats/compare?a=Amber_craft&b=MangroveOtter', 'compare-same': '/stats/compare?a=Amber_craft&b=amber_craft',
	milestones: '/stats/milestones', server: '/stats/server', search: '/stats/search', 'search-many': '/stats/search?q=e', 'search-none': '/stats/search?q=xyzxyz'
};
/** Every page in light, then in dark. */
async function lookAtAll(page: Page, base: string, name: string, paths = PAGES): Promise<void> {
	const found: string[] = [];
	for (const colorScheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		for (const [file, path] of Object.entries(paths)) {
			await page.goto(base + path);
			found.push(...(await lookOver(page)).map((problem) => `${path} ${colorScheme}: ${problem}`));
			await shot(page, `stats-${file}-${name}${colorScheme === 'dark' ? '-dark' : ''}`);
		}
	}
	assert.deepEqual(found, []);
}
for (const [size, viewport] of Object.entries({ desk: { width: 1360, height: 900 }, phone: { width: 390, height: 844 }, small: { width: 360, height: 740 } })) {
	for (const locale of ['en-GB', 'de-DE']) {
		test(`readable, nothing cut off: ${size}, ${locale}`, async () => {
			const page = await site.visitor({ viewport, locale, reducedMotion: 'reduce' });
			await lookAtAll(page, site.base, `${size}-${locale.slice(0, 2)}`);
			await page.context().close();
		});
	}
}

test('from the start page to a profile: suggestions, keyboard, tabs', async () => {
	const page = await site.visitor();
	await page.goto(site.base);
	await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Stats' }).click();
	await page.getByRole('heading', { name: 'Look up any player' }).waitFor();
	assert.equal(await page.locator('.nav [aria-current="page"]').textContent(), 'Stats');
	const field = page.getByRole('combobox', { name: 'Player name' });
	await field.pressSequentially('mangro');
	await page.getByRole('option', { name: /MangroveOtter profile private/ }).waitFor();
	await shot(page, 'stats-suggestions');
	await field.fill('xyzxyz');
	await page.getByText('No player name contains “xyzxyz”.').waitFor();
	await field.fill('amber');
	await page.getByRole('option', { name: 'Amber_craft' }).waitFor();
	await field.press('ArrowDown');
	assert.equal(await page.getByRole('option', { name: 'Amber_craft' }).getAttribute('aria-selected'), 'true');
	await field.press('Enter');
	await page.waitForURL(`${site.base}/stats/players/Amber_craft`);
	const areas = page.getByRole('navigation', { name: 'Stats' });
	assert.equal(await areas.locator('[aria-current="page"]').textContent(), 'Players');
	await areas.getByRole('link', { name: 'Leaderboards' }).click();
	await page.getByRole('heading', { name: 'Leaderboards', level: 1 }).waitFor();
	assert.equal(await areas.locator('[aria-current="page"]').textContent(), 'Leaderboards');
	await page.getByRole('link', { name: 'Active playtime' }).click();
	await page.getByRole('heading', { name: 'Active playtime', level: 1 }).waitFor();
	await page.getByRole('navigation', { name: 'Period' }).getByRole('link', { name: 'All time' }).click();
	await page.waitForURL('**/playtime.active?period=all-time');
	assert.equal(await page.locator('tbody tr').count(), 98);
	await page.context().close();
});

test('a profile: its lists can be filtered, changed and shown in full', async () => {
	const page = await site.visitor();
	await page.goto(`${site.base}/stats/players/Amber_craft?period=week`);
	const rows = page.locator('#lists tbody tr');
	assert.equal(await rows.count(), 25);
	await page.getByLabel('Filter this list').fill('stone');
	await page.waitForFunction(() => [...document.querySelectorAll('#lists tbody tr')].every((r) => /stone/i.test(r.textContent!)));
	await page.getByLabel('Filter this list').fill('xyzxyz');
	await page.getByText('Nothing in this list matches “xyzxyz”.').waitFor();
	await page.getByLabel('Filter this list').fill('');
	await page.getByRole('link', { name: /^Show all/ }).click();
	await page.waitForURL('**all=1#lists');
	assert.ok(await rows.count() > 25);
	await page.getByRole('link', { name: 'Killed', exact: true }).click();
	await page.getByRole('columnheader', { name: 'Mob' }).waitFor();
	assert.match(page.url(), /period=week/, 'the period stays');
	await page.context().close();
});

test('everything works without scripts too', async () => {
	const page = await site.visitor({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
	await page.goto(`${site.base}/stats`);
	const find = async (name: string) => { await page.getByRole('combobox', { name: 'Player name' }).fill(name); await page.getByRole('button', { name: 'Find player' }).click(); };
	await find('amber');
	await page.getByRole('heading', { name: 'Players matching “amber”' }).waitFor();
	await find('AMBER_craft');
	await page.getByRole('heading', { name: 'Amber_craft', level: 1 }).waitFor();
	await page.getByLabel('Filter this list').fill('stone');
	await page.getByLabel('Filter this list').press('Enter');
	assert.ok((await page.locator('#lists tbody tr').allTextContents()).every((text) => /stone/i.test(text)));
	await page.getByRole('link', { name: 'Compare with someone' }).click();
	await page.getByLabel('Second player').fill('KelpCat');
	await page.getByRole('button', { name: 'Compare' }).click();
	await page.getByRole('columnheader', { name: 'KelpCat' }).first().waitFor();
	await page.context().close();
});

test('distances are chosen in the display menu, which only offers them here', async () => {
	const page = await site.visitor();
	await page.goto(`${site.base}/stats/leaderboards/travel.total`);
	assert.match((await page.locator('tbody tr').first().textContent())!, /km/);
	await page.locator('summary', { hasText: 'Display' }).click();
	await shot(page, 'stats-display-open');
	await page.getByText('Blocks', { exact: true }).click();
	await page.locator('tbody tr', { hasText: 'blocks' }).first().waitFor();
	assert.equal(new URL(page.url()).pathname, '/stats/leaderboards/travel.total', 'back on the same page');
	await page.goto(site.base);
	await page.locator('summary', { hasText: 'Display' }).click();
	assert.equal(await page.getByText('Blocks', { exact: true }).count(), 0);
	assert.equal(await page.getByText('Stats as of').count(), 0, 'nor the time of the stats');
	await page.context().close();
});

test('addresses: other spellings, unknown ones, no search engines', async () => {
	const get = (path: string) => fetch(site.base + path, { redirect: 'manual' });
	const lower = await get('/stats/players/amber_craft?period=week');
	assert.deepEqual([lower.status, lower.headers.get('location')], [301, '/stats/players/Amber_craft?period=week']);
	assert.equal((await get('/stats/search?q=amber_craft')).headers.get('location'), '/stats/players/Amber_craft');
	for (const path of ['/stats/players/Nobody', '/stats/leaderboards/nonsense', '/stats/nonsense']) assert.equal((await get(path)).status, 404, path);
	for (const path of Object.values(PAGES)) assert.match(await (await get(path)).text(), /<meta name="robots" content="noindex"/, path);
	assert.match(await (await get('/stats')).text(), /Stats as of .* From oStats 1\.1\.0\./);
});

test('heads and skins come from this site, only of players the stats show', async () => {
	const get = async (path: string) => Buffer.from(await (await fetch(site.base + path)).arrayBuffer());
	const html = await (await fetch(`${site.base}/stats/players/Amber_craft`)).text();
	assert.ok(html.includes(`/skins/body/${AMBER}`) && !html.includes('127.0.0.1'));
	asked.length = 0;
	assert.deepEqual(await get(`/skins/body/${AMBER}`), picture);
	assert.deepEqual(await get(`/heads/${HIDDEN}/48`), head, 'on a board');
	const before = asked.length;
	for (const path of [`/skins/body/${HIDDEN}`, `/skins/body/${AMBER.replace(/^./, 'f')}`, `/heads/${AMBER.replace(/^./, 'f')}/48`, '/skins/body/steve']) assert.ok((await get(path)).length < 100, path);
	assert.equal(asked.length, before, 'nobody else is even asked for');
});

test('nobody finds a player the public documents don’t name', async () => {
	const uuid = '12345678-1234-4234-8234-123456789abc';
	await plugin.update([{ kind: 'account', id: uuid, doc: { uuid, name: 'Hidden_one', settings: {} } }]);
	const found = async (q: string) => (await (await fetch(`${site.base}/api/stats/search?q=${q}`)).json() as { name: string }[]).map((p) => p.name);
	assert.deepEqual(await found('hidden_one'), []);
	assert.deepEqual(await found('amber_c'), ['Amber_craft']);
	assert.deepEqual(await found(''), []);
	assert.equal((await fetch(`${site.base}/stats/players/Hidden_one`)).status, 404);
	for (const path of ['/stats/search?q=hidden', '/stats/compare?a=Hidden_one&b=Amber_craft', '/stats', '/stats/leaderboards', '/stats/server']) assert.doesNotMatch(await (await fetch(site.base + path)).text(), new RegExp(uuid), path);
	assert.ok((await (await fetch(`${site.base}/heads/${uuid}/48`)).arrayBuffer()).byteLength < 100);
});

test('the start page shows the best of the week', async () => {
	const page = await site.visitor({ viewport: { width: 390, height: 844 } });
	await page.goto(site.base);
	await page.getByRole('heading', { name: 'M4U is open' }).waitFor();
	assert.ok(await page.locator('.leaders li').count() > 6);
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'home-week-phone');
	await page.getByRole('link', { name: 'All stats' }).click();
	await page.getByRole('heading', { name: 'Look up any player' }).waitFor();
	assert.equal(await page.getByText('before the start').count(), 0);
	await page.context().close();
});

test('the plugin needs no Origin but a signature; nothing else gets in', async () => {
	assert.deepEqual(await plugin.poll(), []);
	for (const endpoint of ['publish', 'poll']) {
		assert.equal((await fetch(`${site.base}/api/server/${endpoint}`, { method: 'POST', body: '{}' })).status, 401);
		assert.equal((await fetch(`${site.base}/api/server/${endpoint}`)).status, 405);
	}
	assert.equal((await fetch(plugin.request('nonsense', {}))).status, 404);
	assert.equal((await fetch(new Plugin(site.base, `${SECRET}x`).request('poll', { protocol: 1, ack: [] }))).status, 401);
	assert.equal((await fetch(plugin.request('publish', 'x'.repeat(1_100_000)))).status, 413, 'larger than any the plugin sends');
	assert.equal((await fetch(`${site.base}/api/stats/search`, { method: 'POST', body: '{}' })).status, 403);
});

test('before the first stats, with a single player, and behind a proxy with https', async (t) => {
	const fresh = new Site(3231, { ...database('fresh'), ORIGIN: 'https://o-net.example', OSTATS_SECRET: SECRET, ADDRESS_HEADER: 'CF-Connecting-IP' });
	t.after(() => fresh.stop());
	await fresh.start();
	const page = await fresh.visitor();
	await lookAtAll(page, fresh.base, 'fresh', { nothing: '/stats', 'nothing-board': '/stats/leaderboards/playtime.active' });
	for (const path of ['/stats', '/stats/leaderboards', '/stats/milestones', '/stats/server', '/stats/compare', '/stats/search?q=a']) {
		assert.equal((await page.goto(fresh.base + path))!.status(), 200, path);
		await page.getByRole('heading', { name: 'No stats yet' }).waitFor();
		await page.getByText('Counting starts when M4U opens.').waitFor();
	}
	assert.equal(await page.title(), 'No stats yet: o-net');
	assert.equal(await page.getByText('Stats as of').count(), 0);
	assert.equal((await fetch(`${fresh.base}/stats`)).headers.get('strict-transport-security'), 'max-age=31536000');

	// The plugin may come past the proxy, without the header that has the visitor's address.
	const one = { uuid: AMBER, name: 'Only_one' };
	const game = new Plugin(fresh.base, SECRET);
	const place = [{ ...one, rank: 1, value: 3_600_000 }];
	await game.full([docs[0], { kind: 'board', id: 'playtime.active', doc: { periods: { 'all-time': place, week: place, month: [] } } }, { kind: 'player', id: one.uuid, doc: { ...one, firstSeen: Date.now(), lastSeen: Date.now(), stats: { 'playtime.active': 3_600_000 }, lists: { mined: {} }, visited: { biomes: [], dimensions: [] } } }]);
	const phone = await fresh.visitor({ viewport: { width: 390, height: 844 }, locale: 'de-DE' });
	for (const [visitor, name] of [[page, 'one'], [phone, 'one-phone']] as const) {
		await lookAtAll(visitor, fresh.base, name, { start: '/stats', board: '/stats/leaderboards/playtime.active', 'board-empty': '/stats/leaderboards/playtime.active?period=month', profile: '/stats/players/Only_one', milestones: '/stats/milestones', server: '/stats/server' });
	}
	await page.goto(`${fresh.base}/stats`);
	await page.getByText('These numbers are from before the start.').waitFor();
	assert.ok(await fresh.stop());
	assert.deepEqual(fresh.problems, []);
});

test('without the secret, or with a bad one, the rest of the site goes on', async (t) => {
	const bare = new Site(3232, { ...database('bare'), OSTATS_SECRET: '' });
	const broken = new Site(3233, { ...database('broken'), OSTATS_SECRET: 'short' });
	t.after(() => Promise.all([bare.stop(), broken.stop()]));
	await Promise.all([bare.start(), broken.start()]);
	assert.match(await (await fetch(`${bare.base}/stats`)).text(), /No stats yet/);
	const answer = await fetch(new Plugin(bare.base, SECRET).request('poll', { protocol: 1, ack: [] }));
	assert.deepEqual([answer.status, await answer.json()], [503, { error: 'OSTATS_SECRET is not set on the website' }]);
	assert.equal((await fetch(`${broken.base}/stats`)).status, 503);
	assert.equal((await fetch(`${broken.base}/`)).status, 200);
	assert.equal((await fetch(new Plugin(broken.base, SECRET).request('poll', { protocol: 1, ack: [] }))).status, 503);
	assert.deepEqual((await (await fetch(`${broken.base}/api/health`)).json() as { broken: string[] }).broken, ['stats']);
	assert.ok(await bare.stop() && await broken.stop());
	assert.deepEqual(bare.problems, []);
	assert.ok(broken.problems.some((p) => p.includes('OSTATS_SECRET needs at least 32 characters')), 'the log says why');
});
