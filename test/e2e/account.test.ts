/** Logging in with (pretend) Discord, My account, and what happens when Discord or the database is away. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Fake, snowflake } from '../../scripts/fake.ts';
import { everyLook, lookOver, shot, Site } from './site.ts';

const PLAYER = snowflake(Date.now() - 400 * 86_400_000, 2);
const folder = mkdtempSync(join(tmpdir(), 'onet-e2e-'));
const fake = new Fake();
let site: Site;
let services: Record<string, string>;

before(async () => {
	services = fake.settings(await fake.start());
	fake.users.set(PLAYER, { id: PLAYER, name: 'Lune', roles: [] });
	site = new Site(3221, { ...services, DATABASE_URL: process.env.E2E_DATABASE ?? `sqlite:${join(folder, 'e2e.db')}`, DATABASE_PREFIX: `e${Date.now().toString(36)}_`, DATA_DIR: folder });
	await site.start();
});
after(async () => {
	const stopped = await site.stop();
	fake.stop();
	rmSync(folder, { recursive: true, force: true });
	assert.ok(stopped, 'the server stops when asked, also with an open database');
	assert.deepEqual(site.problems.filter((p) => !p.includes('A Discord login failed')), []);
});

test('log in from the header, look at My account, log out', async () => {
	fake.current = PLAYER;
	const page = await site.visitor();
	await page.goto(site.base);
	await page.getByRole('link', { name: 'Log in' }).click();
	await page.getByRole('heading', { name: 'Log in' }).waitFor();
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'login');
	await page.getByRole('link', { name: 'Log in with Discord' }).click();
	await page.waitForURL(`${site.base}/me`);
	await page.getByText('You are logged in as Lune.').waitFor();
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'me');
	const cookies = (await page.context().cookies()).find((c) => c.name === 'onet_session')!;
	assert.ok(cookies.httpOnly && cookies.sameSite === 'Lax');
	assert.equal((await page.goto(`${site.base}/`))!.headers()['cache-control'], 'private, no-store');
	await page.goto(`${site.base}/me`);
	const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download my data' }).click()]);
	assert.equal(file.suggestedFilename(), 'o-net-data.json');
	await page.getByRole('button', { name: 'Log out' }).click();
	await page.waitForURL(`${site.base}/`);
	await page.getByRole('link', { name: 'Log in' }).waitFor();
	await page.context().close();
});

test('my data can be downloaded and deleted, also without scripts', async () => {
	fake.current = PLAYER;
	const page = await site.visitor({ javaScriptEnabled: false, locale: 'de-DE', viewport: { width: 390, height: 844 } });
	await page.goto(`${site.base}/me`);
	await page.getByRole('link', { name: 'Mit Discord anmelden' }).click();
	await page.getByRole('heading', { name: 'Mein Konto' }).waitFor();
	const data = await (await page.request.get(`${site.base}/me/data`)).json() as { account: { discord: { name: string } } };
	assert.equal(data.account.discord.name, 'Lune');
	await page.locator('summary', { hasText: 'Mein Konto löschen' }).click();
	await shot(page, 'me-delete-phone');
	await page.getByLabel('Ja, alles löschen').check();
	await page.getByRole('button', { name: 'Mein Konto löschen' }).click();
	await page.waitForURL(`${site.base}/`);
	await page.goto(`${site.base}/me`);
	await page.getByRole('heading', { name: 'Anmelden' }).waitFor();
	await page.context().close();
});

test('strangers get to the login, and a login never leads to another site', async () => {
	const answer = await fetch(`${site.base}/me`, { redirect: 'manual' });
	assert.equal(answer.headers.get('location'), '/login?next=%2Fme');
	assert.equal((await fetch(`${site.base}/me/data`, { redirect: 'manual' })).status, 303);
	assert.match(await (await fetch(`${site.base}/login?next=//evil.example/x`)).text(), /href="\/auth\/discord\?next=%2F"/);
	assert.match((await fetch(`${site.base}/auth/callback?code=x&state=y`, { redirect: 'manual' })).headers.get('location')!, /error=failed/);
	assert.equal((await fetch(`${site.base}/logout`, { method: 'POST', headers: { origin: 'https://evil.example' } })).status, 403);
	const other = await fetch(site.base.replace('localhost', '127.0.0.1') + '/auth/discord?next=/me', { redirect: 'manual' });
	assert.equal(other.headers.get('location'), `${site.base}/auth/discord?moved&next=%2Fme`, 'the login starts where it comes back to');
});

test('a head nobody may see looks like one that doesn’t exist', async () => {
	const answer = await fetch(`${site.base}/heads/6f1d2a4e-8a4b-4c1e-9d55-0b6a8f1e2c3d/48`);
	assert.equal(answer.status, 200);
	assert.equal(answer.headers.get('content-type'), 'image/png');
	assert.ok((await answer.arrayBuffer()).byteLength < 100);
	assert.equal((await fetch(`${site.base}/heads/nonsense/x`)).status, 200);
});

test('Discord is down: people stay logged in, a new login says so', async () => {
	fake.current = PLAYER;
	const page = await site.visitor();
	await page.goto(`${site.base}/auth/discord?next=/me`);
	await page.waitForURL(`${site.base}/me`);
	fake.discordDown = true;
	await page.reload();
	await page.getByText('You are logged in as Lune.').waitFor();
	const stranger = await site.visitor();
	await stranger.goto(`${site.base}/auth/discord?next=/me`);
	await stranger.getByRole('alert').getByText('The login didn’t work. Try it again.').waitFor();
	fake.discordDown = false;
	await page.context().close(); await stranger.context().close();
	assert.deepEqual(await (await fetch(`${site.base}/api/health`)).json(), { ok: true, database: true, broken: [] });
});

test('an area is off: My account says why data can’t be downloaded or deleted, and nothing is lost', async (t) => {
	const half = new Site(3223, { ...services, DATABASE_URL: `sqlite:${join(folder, 'half.db')}`, DATA_DIR: folder, OSTATS_SECRET: 'short' });
	t.after(() => half.stop());
	await half.start();
	for (const [locale, said, sure] of [['en-GB', 'your data can’t be downloaded or deleted completely. Try it again later.', 'Delete my account'], ['de-DE', 'lassen sich deine Daten nicht vollständig herunterladen oder löschen. Versuch es später noch einmal.', 'Mein Konto löschen']]) {
		const page = await half.person(fake, PLAYER, { locale });
		await page.getByText(said).waitFor();
		assert.equal(await page.getByText(sure).count(), 0, 'no button that can’t work');
		await everyLook(page, `me-area-off-${locale.slice(0, 2)}`);
		// Someone who had the page open since before still has the old buttons.
		await page.goto(`${half.base}/me/data`);
		assert.equal(page.url(), `${half.base}/me#data`);
		await page.getByText(said).waitFor();
		const answer = await page.request.post(`${half.base}/me?/delete`, { form: { sure: 'yes' }, headers: { origin: half.base, accept: 'text/html', 'accept-language': locale } });
		assert.equal(answer.status(), 503);
		assert.match(await answer.text(), new RegExp(said));
		await page.reload();
		await page.getByText('Lune').waitFor();
		await page.context().close();
	}
	assert.ok(await half.stop());
	assert.deepEqual(half.problems.filter((p) => !p.includes('OSTATS_SECRET needs at least 32 characters')), []);
});

test('the database is down: the start page still works, the rest says so', async () => {
	const file = join(folder, 'not-a-folder');
	writeFileSync(file, 'x');
	const broken = new Site(3222, { DISCORD_CLIENT_ID: '1', DISCORD_CLIENT_SECRET: 'x', DATABASE_URL: `sqlite:${join(file, 'x.db')}` });
	await broken.start();
	const page = await broken.visitor();
	assert.equal((await page.goto(broken.base))!.status(), 200);
	await page.getByRole('heading', { name: 'M4U opens in 2027' }).waitFor();
	assert.equal((await page.goto(`${broken.base}/me`))!.status(), 503);
	await page.getByRole('heading', { name: 'Something went wrong' }).waitFor();
	await page.goto(`${broken.base}/login`);
	await page.getByText('Logging in doesn’t work at the moment.').waitFor();
	assert.equal((await fetch(`${broken.base}/api/health`)).status, 503);
	assert.ok(await broken.stop());
	assert.ok(broken.problems.some((p) => p.includes('The website could not start yet')), 'the log says why');
});
