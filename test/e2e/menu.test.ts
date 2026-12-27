/** The two addresses the modpack's main menu asks for, the way FancyMenu asks, and the editor's tab behind them. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import sharp from 'sharp';
import { Fake, snowflake } from '../../scripts/fake.ts';
import { everyLook, lookOver, shot, Site } from './site.ts';

const OWNER = snowflake(Date.now() - 2000 * 86_400_000, 1);
const folder = mkdtempSync(join(tmpdir(), 'onet-e2e-'));
const fake = new Fake();
let site: Site;
let settings: Record<string, string>;
const file = (name: string) => join(folder, `${name}.png`);

before(async () => {
	const draw = (red: number, width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: red, g: 110, b: 90 } } }).png();
	for (const [name, red, width, height] of [['harbour', 60, 2560, 1440], ['tower', 120, 1920, 1080], ['small', 180, 1280, 720]] as const) await draw(red, width, height).toFile(file(name));
	fake.users.set(OWNER, { id: OWNER, name: 'Adrian', roles: [] });
	settings = { ...fake.settings(await fake.start()), OWNER_IDS: OWNER, DATABASE_URL: process.env.E2E_DATABASE ?? `sqlite:${join(folder, 'e2e.db')}`, DATABASE_PREFIX: `m${Date.now().toString(36)}_`, DATA_DIR: folder };
	site = new Site(3261, settings);
	await site.start();
});
after(async () => {
	const stopped = await site.stop();
	fake.stop();
	rmSync(folder, { recursive: true, force: true });
	assert.ok(stopped, 'the server stops when asked');
	assert.deepEqual(site.problems, []);
});

/** `HEAD`, then `GET`, without following anything; both must say the same. */
async function ask(url: string, base = site.base): Promise<{ status: number; type: string | null; body: Buffer }> {
	const [head, get] = [await fetch(new URL(url, base), { method: 'HEAD', redirect: 'manual' }), await fetch(new URL(url, base), { redirect: 'manual' })];
	assert.equal(head.status, get.status, url);
	assert.equal(head.headers.get('content-type'), get.headers.get('content-type'), url);
	for (const answer of [head, get]) {
		assert.equal(answer.headers.get('cache-control'), 'no-store', url);
		assert.equal(answer.headers.get('set-cookie'), null, url);
		assert.equal(answer.headers.get('x-robots-tag'), 'noindex', url);
	}
	return { status: get.status, type: get.headers.get('content-type'), body: Buffer.from(await get.arrayBuffer()) };
}
const menu = async (base?: string) => { const { status, type, body } = await ask('/menu/picture.json', base); return { status, type, json: status === 200 ? JSON.parse(String(body)) as Record<string, unknown> : null }; };
const open = async (page: Page) => { await page.goto(`${site.base}/staff/content?part=menu`); await page.getByRole('heading', { name: 'Builds in the modpack’s menu' }).waitFor(); };
const add = async (page: Page, n: number, name: string, builder: string, agreed: string) => {
	await page.getByRole('button', { name: 'Add an entry' }).click();
	await page.locator('input[type="file"]').nth(n).setInputFiles(file(name));
	await page.locator('.edit__picture').nth(n).waitFor();
	await page.getByLabel('Builder’s Minecraft name').nth(n).fill(builder);
	await page.getByLabel('Agreed on').nth(n).fill(agreed);
};
const save = async (page: Page) => {
	const answer = page.waitForResponse((r) => r.url().includes('?/save'));
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await answer;
};

test('an empty list: 404 for both, not an error page', async () => {
	for (const path of ['/menu/picture.json', `/menu/pictures/${'0'.repeat(32)}.jpg`, '/menu/pictures/x.jpg']) {
		const { status, body } = await ask(path);
		assert.deepEqual([status, body.length], [404, 0], path);
	}
});

test('staff add a build, mistakes are explained, and the menu gets it', async () => {
	const page = await site.person(fake, OWNER);
	await open(page);
	assert.equal(await page.getByRole('button', { name: 'Preview' }).count(), 0, 'there is no page to preview');
	await everyLook(page, 'editor-menu-empty');
	await add(page, 0, 'small', '', '2099-01-01');
	await save(page);
	await page.getByText('This picture is too small.').waitFor();
	await page.getByText('This day is still to come.').waitFor();
	await page.locator('input[type="file"]').setInputFiles(file('harbour'));
	await page.getByLabel('Agreed on').fill('');
	await save(page);
	await page.getByText('Fill this in.', { exact: true }).waitFor();
	await page.getByLabel('Agreed on').fill('2026-12-20');
	await add(page, 1, 'harbour', '_Steve_', '2026-12-20');
	await save(page);
	await page.getByText('This picture is in the list already.').waitFor();
	await page.getByRole('button', { name: 'Remove', exact: true }).last().click();
	await save(page);
	await page.getByText('Saved. It’s live now.').waitFor();

	const { status, type, json } = await menu();
	assert.equal(status, 200);
	assert.match(type!, /^application\/json/);
	assert.deepEqual(Object.keys(json!), ['version', 'builder', 'picture']);
	assert.deepEqual([json!.version, json!.builder], [1, ''], 'without a name it is an empty text');
	assert.match(String(json!.picture), new RegExp(`^${site.base}/menu/pictures/[0-9a-f]{32}\\.jpg$`));
	const picture = await ask(String(json!.picture));
	assert.deepEqual([picture.status, picture.type], [200, 'image/jpeg']);
	const { format, width, height } = await sharp(picture.body).metadata();
	assert.deepEqual([format, width, height], ['jpeg', 1920, 1080]);

	// Nobody finds the uncropped original: not with this address, and not on the front page.
	const original = /\/pictures\/([0-9a-f-]{36})/.exec((await page.locator('.edit__picture').getAttribute('src'))!)![1];
	assert.ok(!String(json!.picture).includes(original.slice(0, 8)));
	assert.equal((await fetch(`${site.base}/pictures/${/([0-9a-f]{32})/.exec(String(json!.picture))![1]}`)).status, 404);
	for (const path of ['/', '/rules', '/apply']) assert.ok(!(await (await fetch(site.base + path)).text()).includes(original), path);
	await page.context().close();
});

test('the same address after another name and after a restart; gone once the entry is removed', async () => {
	const address = String((await menu()).json!.picture);
	const { body } = await ask(address);
	const page = await site.person(fake, OWNER);
	await open(page);
	await page.getByLabel('Builder’s Minecraft name').fill('_Steve_');
	await save(page);
	await page.getByText('Saved. It’s live now.').waitFor();
	assert.deepEqual((await menu()).json, { version: 1, builder: '_Steve_', picture: address });
	assert.ok(await site.stop());
	await site.start();
	assert.ok((await ask(address)).body.equals(body));
	const again = await site.person(fake, OWNER);
	await open(again);
	await add(again, 1, 'tower', 'Fernweh_', '2026-12-21');
	await again.getByRole('button', { name: 'Remove', exact: true }).nth(1).click();
	await save(again);
	await again.getByText('Saved. It’s live now.').waitFor();
	assert.equal((await ask(address)).status, 404);
	assert.equal((await menu()).json!.builder, 'Fernweh_');
	await again.context().close();
});

test('delete for good: a picture that is only in earlier versions, and one the front page shows', async () => {
	const page = await site.person(fake, OWNER);
	await page.goto(`${site.base}/staff/content?part=headline`);
	await page.locator('input[type="file"]').setInputFiles(file('tower'));
	await page.locator('.edit__picture').waitFor();
	await save(page);
	await page.getByText('Saved. It’s live now.').waitFor();
	await open(page);
	await page.locator('summary', { hasText: 'Delete for good' }).first().click();
	const row = (name: string) => page.locator('.entries > li', { has: page.getByRole('heading', { name, exact: true }) });
	await row('_Steve_').getByText('Only in earlier versions').waitFor();
	await row('Fernweh_').getByText('Also shown in: Headline until the launch.').waitFor();
	await everyLook(page, 'editor-menu');
	const [entry, button] = [await page.locator('.edit__entry').last().boundingBox(), await page.getByRole('button', { name: 'Add an entry' }).boundingBox()];
	assert.ok(button!.y - (entry!.y + entry!.height) >= 16, 'the button keeps its distance from the line above it');
	for (const [look, options, list] of [['desk-dark-en', { colorScheme: 'dark' }, 'Delete for good'], ['phone-light-de', { viewport: { width: 390, height: 844 }, locale: 'de-DE' }, 'Endgültig löschen'], ['small-dark-de', { viewport: { width: 360, height: 740 }, locale: 'de-DE', colorScheme: 'dark' }, 'Endgültig löschen']] as const) {
		const other = await site.person(fake, OWNER, options);
		await other.goto(`${site.base}/staff/content?part=menu`);
		await other.locator('summary', { hasText: list }).first().click();
		await other.locator('.entries summary', { hasText: list }).first().click();
		await other.locator('.edit__small').last().scrollIntoViewIfNeeded();
		await other.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.edit__small')].every((image) => image.complete));
		assert.deepEqual(await lookOver(other), [], look);
		await shot(other, `editor-menu-delete-${look}`);
		await other.context().close();
	}
	const show = async (name: string) => { if (!(await row(name).isVisible())) await page.locator('summary', { hasText: 'Delete for good' }).first().click(); };
	const remove = async (name: string) => {
		await show(name);
		await row(name).locator('summary').click();
		await row(name).getByLabel('Yes, delete this picture for good').check();
		await row(name).getByRole('button', { name: 'Delete for good' }).click();
	};
	await show('_Steve_');
	const src = async (name: string) => (await row(name).locator('img').getAttribute('src'))!;
	const [steve, fernweh] = [await src('_Steve_'), await src('Fernweh_')];
	await remove('_Steve_');
	await page.getByText('Deleted for good.', { exact: true }).waitFor();
	assert.equal((await fetch(site.base + steve)).status, 404);
	await remove('Fernweh_');
	await page.getByText('Name and day are deleted for good, but the picture is still public, because it is shown in: Headline until the launch.').waitFor();
	assert.equal((await fetch(site.base + fernweh)).status, 200);
	assert.equal((await menu()).status, 404);
	// Without the tick nothing is deleted, whatever sends it.
	const answer = await page.request.post(`${site.base}/staff/content?/gone&part=menu`, { headers: { origin: site.base, accept: 'text/html' }, form: { picture: 'x' } });
	assert.equal(answer.status(), 400);
	await page.context().close();
});

test('404 as well while the content is off, and while the database is away from the start', async (t) => {
	const off = new Site(3262, { ...settings, DATABASE_URL: `sqlite:${join(folder, 'newer.db')}` });
	const away = new Site(3263, { ...settings, DATABASE_URL: `sqlite:${join(file('tower'), 'x.db')}` });
	await off.prepare(async ({ core }) => { await core.db.run(`UPDATE ${core.config.database.prefix}versions SET version = 99 WHERE area = 'content'`); });
	t.after(() => Promise.all([off.stop(), away.stop()]));
	await Promise.all([off.start(), away.start()]);
	for (const { base } of [off, away]) {
		assert.equal((await menu(base)).status, 404);
		assert.equal((await ask(`/menu/pictures/${'0'.repeat(32)}.jpg`, base)).status, 404);
	}
});
