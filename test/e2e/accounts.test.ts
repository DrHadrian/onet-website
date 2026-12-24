/** My account: connecting a Minecraft account with a link from the game, its settings, and second accounts. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { documents } from '../../scripts/demo-stats.ts';
import { Fake, snowflake } from '../../scripts/fake.ts';
import { Plugin, type Doc } from '../../scripts/plugin.ts';
import { everyLook, lookOver, shot, Site } from './site.ts';

const DAY = 86_400_000;
const [PLAYER, OTHER, OWNER] = [400, 300, 2000].map((days, i) => snowflake(Date.now() - days * DAY, i + 1));
const SECRET = 'e2e-secret-0123456789-abcdefghijklmnop';
const STEVE = { uuid: '11111111-2222-4333-8444-555555555555', name: 'Steve' };
const folder = mkdtempSync(join(tmpdir(), 'onet-e2e-'));
const fake = new Fake();
let site: Site;
let plugin: Plugin;
const account = (settings: Record<string, string> = {}): Doc => ({ kind: 'account', id: STEVE.uuid, doc: { ...STEVE, settings } });

before(async () => {
	const services = await fake.start();
	for (const [id, name] of [[PLAYER, 'Lune'], [OTHER, 'Kite'], [OWNER, 'Adrian']]) fake.users.set(id, { id, name, roles: [] });
	site = new Site(3245, { ...fake.settings(services), DATABASE_URL: process.env.E2E_DATABASE ?? `sqlite:${join(folder, 'e2e.db')}`, DATABASE_PREFIX: `e${Date.now().toString(36)}a_`, DATA_DIR: folder, OSTATS_SECRET: SECRET, OWNER_IDS: OWNER });
	// Someone who may play already, so they can ask for a second account.
	await site.prepare(async ({ core, applications, content }) => {
		const { forms, sending, review, t } = applications!;
		const as = async (id: string) => (await core.accounts.session(await core.accounts.signIn(fake.users.get(id)!, 'en'), 'web'))!;
		const { id } = (await forms.all())[0];
		await forms.open(await as(OWNER), id, true);
		const form = await forms.get('id', id);
		await sending.saveDraft(PLAYER, form, { minecraft: 'Lunevik', age: 20, plans: 'Build a harbour town with two friends. We want shops at the docks.', before: 'no', banned: 'no', agree: true });
		await review.vote(await as(OWNER), await sending.send(await as(PLAYER), form), 'accept');
		await core.db.run(`UPDATE ${t.applications} SET effective_at = ?`, [Date.now() - 1]);
		await content!.save(await as(OWNER), 'launch', 0, { at: '2026-01-01T18:00', discord: '', address: 'play.o-net.live' });
		await core.db.run(`DELETE FROM ${core.t.jobs}`);
	});
	await site.start();
	plugin = new Plugin(site.base, SECRET);
	await plugin.full(documents().filter((d) => d.kind === 'catalog'));
	await plugin.poll();
});
after(async () => {
	const stopped = await site.stop();
	fake.stop();
	rmSync(folder, { recursive: true, force: true });
	assert.ok(stopped, 'the server stops when asked');
	assert.deepEqual(site.problems, []);
});

test('from the link in the game, through the login, to a connected account and its settings', async () => {
	const page = await site.visitor();
	const asked: string[] = [];
	page.on('request', (request) => { asked.push(request.url(), request.headers().referer ?? ''); });
	fake.current = PLAYER;
	const token = plugin.link(STEVE);
	await page.goto(`${site.base}/login#t=${token}`);
	await page.getByText('Log in first. Then you can connect your Minecraft account.').waitFor();
	assert.ok(!page.url().includes('#'));
	await page.getByRole('link', { name: 'Log in with Discord' }).click();
	await page.getByRole('heading', { name: 'Is Steve yours?' }).waitFor();
	await everyLook(page, 'connect');
	assert.ok(!asked.some((url) => url.includes(token)), 'the token is in no address and no Referer');
	await page.getByRole('button', { name: 'Connect', exact: true }).click();
	await page.getByRole('status').getByText('Steve is connected now.').waitFor();
	await page.getByText('The game server is sending the settings.').waitFor();
	await shot(page, 'account-arriving');

	await plugin.update([account({ 'privacy.hide-profile': 'false' })]);
	const hide = page.locator('#settings li', { hasText: 'Hide my profile' });
	await hide.getByRole('button').first().waitFor({ timeout: 10_000 });
	await everyLook(page, 'account');
	const name = 'Hide my profile';
	await hide.getByRole('button', { name: `Switch on: ${name}` }).click();
	await hide.getByText('Waiting for the server…').waitFor();
	const [change] = await plugin.poll(() => 'applied');
	assert.deepEqual([change.uuid, change.value], [STEVE.uuid, 'true']);
	await plugin.update([account({ [change.setting!]: 'true' })]);
	await plugin.poll();
	await hide.getByRole('button', { name: `Switch off: ${name}` }).waitFor({ timeout: 10_000 });

	// The same link again.
	await page.goto(`${site.base}/login#t=${token}`);
	await page.getByRole('alert').getByText('This link was already used.').waitFor();
	assert.deepEqual(await lookOver(page), []);
	await page.context().close();
});

test('an account that belongs to someone else: a warning first, and they are told afterwards', async () => {
	const page = await site.person(fake, OTHER, { locale: 'de-DE' });
	await page.goto(`${site.base}/login#t=${plugin.link(STEVE)}`);
	await page.getByText('gerade mit jemand anderem verbunden').waitFor();
	await shot(page, 'connect-other');
	await page.getByRole('button', { name: 'Nicht verbinden' }).click();
	await page.waitForURL(`${site.base}/me`);
	await page.goto(`${site.base}/me/connect`);
	await page.getByText('Gib in Minecraft /profile link ein').waitFor();
	await page.goto(`${site.base}/login#t=${plugin.link(STEVE)}`);
	await page.getByRole('button', { name: 'Verbinden', exact: true }).click();
	await page.getByText('Steve ist jetzt verbunden.').waitFor();

	const before = await site.person(fake, PLAYER);
	await before.getByText('Steve was connected with another account on').waitFor();
	assert.deepEqual(await lookOver(before), []);
	await shot(before, 'account-moved');
	await before.getByRole('button', { name: 'Got it' }).click();
	await before.getByText('Steve was connected with another account').waitFor({ state: 'detached' });

	await page.goto(`${site.base}/me`);
	await page.getByRole('button', { name: 'Trennen: Steve' }).click();
	await page.getByText('Noch ist kein Minecraft-Account verbunden.').waitFor();
	assert.deepEqual((await plugin.poll()).map((c) => c.type), ['unlink'], 'the game server hears of it');
	await page.context().close(); await before.context().close();
});

test('asking for a second account, and taking it back; also without scripts', async () => {
	const page = await site.person(fake, PLAYER);
	await page.getByText('Can play on the network').waitFor();
	await page.getByText('You can join now: play.o-net.live').waitFor();
	const ask = async (name: string) => {
		if (!await page.getByLabel('Name of the Minecraft account').isVisible()) await page.locator('summary', { hasText: 'Ask for a second account' }).click();
		await page.getByLabel('Name of the Minecraft account').fill(name);
		await page.getByRole('button', { name: 'Ask the team' }).click();
	};
	await ask('NobodyHere');
	await page.getByRole('alert').getByText('There is no Java account with this name.').waitFor();
	await ask('mossbeard');
	await page.getByText('You asked the team on').waitFor();
	await everyLook(page, 'account-second');
	await page.getByRole('button', { name: 'Take back: mossbeard' }).click();
	await page.getByText('You asked the team on').waitFor({ state: 'detached' });
	await page.context().close();

	const plain = await site.person(fake, OTHER, { javaScriptEnabled: false });
	assert.equal(await plain.getByText('Ask for a second account').count(), 0, 'only for people who may play');
	const refused = await plain.request.post(`${site.base}/me?/ask`, { form: { name: 'kitebox' }, headers: { origin: site.base, accept: 'text/html' } });
	assert.match(await refused.text(), /You can’t ask for another account at the moment/);
	await plain.context().close();
});
