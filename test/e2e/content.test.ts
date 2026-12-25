/** The start page, the pages of text, and the staff editor behind them. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContextOptions, Page } from 'playwright-core';
import sharp from 'sharp';
import { Fake, snowflake } from '../../scripts/fake.ts';
import { lookOver, shot, Site } from './site.ts';

const DAY = 86_400_000;
const OWNER = snowflake(Date.now() - 2000 * DAY, 1);
const PLAYER = snowflake(Date.now() - 400 * DAY, 2);
const folder = mkdtempSync(join(tmpdir(), 'onet-e2e-'));
const photo = join(folder, 'harbour.jpg');
const fake = new Fake();
let site: Site;
let services: string;

before(async () => {
	await sharp({ create: { width: 1600, height: 900, channels: 3, background: { r: 60, g: 110, b: 90 } } }).jpeg().toFile(photo);
	writeFileSync(join(folder, 'notes.png'), 'this is not a picture');
	services = await fake.start();
	fake.users.set(OWNER, { id: OWNER, name: 'Adrian', roles: [] });
	fake.users.set(PLAYER, { id: PLAYER, name: 'Lune', roles: [] });
	site = new Site(3251, { ...fake.settings(services), OWNER_IDS: OWNER, DATABASE_URL: process.env.E2E_DATABASE ?? `sqlite:${join(folder, 'e2e.db')}`, DATABASE_PREFIX: `c${Date.now().toString(36)}_`, DATA_DIR: folder });
	await site.start();
});
after(async () => {
	const stopped = await site.stop();
	fake.stop();
	rmSync(folder, { recursive: true, force: true });
	assert.ok(stopped, 'the server stops when asked');
	assert.deepEqual(site.problems, []);
});

const person = (id: string, options: BrowserContextOptions = {}): Promise<Page> => site.person(fake, id, options);
const fill = async (page: Page, label: string, value: string, n = 0) => { await page.getByLabel(label, { exact: true }).nth(n).fill(value); };
const save = async (page: Page) => {
	const answer = page.waitForResponse((r) => r.url().includes('?/save'));
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await answer; // the message may still be there from the last change
	await page.getByText('Saved. It’s live now.').waitFor();
};
const open = async (page: Page, part: string) => { await page.goto(`${site.base}/staff/content?part=${part}`); await page.getByRole('button', { name: 'Preview' }).waitFor(); };

test('before anyone wrote anything: what is missing is left out or says so', async () => {
	const page = await site.visitor();
	await page.goto(site.base);
	await page.getByRole('heading', { name: 'How you get in' }).waitFor();
	for (const name of ['Team', 'Questions', 'Seasons and events', 'What M4U is']) assert.equal(await page.getByRole('heading', { name, exact: true }).count(), 0, name);
	assert.equal(await page.getByRole('link', { name: 'Join the Discord' }).count(), 0, 'no invite, no button');
	assert.ok(!(await page.locator('body').innerText()).includes('['), 'no placeholder reaches visitors');
	await page.goto(`${site.base}/rules`);
	await page.getByText('The rules aren’t written yet.').waitFor();
	await page.goto(`${site.base}/imprint`);
	await page.getByText('This text isn’t written yet.').waitFor();
	await page.context().close();
});

test('the editor is only for people with the right', async () => {
	assert.equal((await fetch(`${site.base}/staff/content`, { redirect: 'manual' })).status, 303);
	const page = await person(PLAYER);
	assert.equal((await page.goto(`${site.base}/staff/content`))!.status(), 403);
	const send = await page.request.post(`${site.base}/staff/content?/save&part=headline`, { headers: { origin: site.base }, form: { version: '0', value: '{}' } });
	assert.equal(send.status(), 403);
	assert.equal((await page.request.post(`${site.base}/api/content/pictures`, { headers: { origin: site.base }, data: Buffer.from('x') })).status(), 403);
	await page.goto(`${site.base}/?preview=headline`);
	assert.equal(await page.getByText('Preview with your unsaved changes').count(), 0);
	await page.context().close();
});

test('staff write the whole site: headline with picture, team, questions, rules, links, launch', async () => {
	const page = await person(OWNER);
	await open(page, 'headline');
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'editor');
	await fill(page, 'Title (English)', '');
	await fill(page, 'Title (German)', '');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await page.getByText('Fill this in, in at least one language.').waitFor();
	await shot(page, 'editor-mistake');
	await fill(page, 'Title (English)', 'M4U opens soon');
	await fill(page, 'Title (German)', 'M4U startet bald');
	await page.locator('input[type="file"]').setInputFiles(join(folder, 'notes.png'));
	await page.getByText('This picture doesn’t work.').waitFor();
	await page.locator('input[type="file"]').setInputFiles(photo);
	await page.locator('.edit__picture').waitFor();
	await fill(page, 'What the picture shows (English)', 'A harbour');
	await fill(page, 'What the picture shows (German)', 'Ein Hafen');

	// The preview shows it to the editor and to nobody else.
	await page.getByRole('button', { name: 'Preview' }).click();
	await page.getByText('Preview with your unsaved changes.').waitFor();
	await page.getByRole('heading', { name: 'M4U opens soon' }).waitFor();
	assert.ok(!(await (await fetch(site.base)).text()).includes('opens soon'));
	await shot(page, 'preview');
	await page.getByRole('link', { name: 'Back to the editor' }).click();
	await page.getByRole('button', { name: 'Preview' }).waitFor();
	assert.equal(await page.getByLabel('Title (English)', { exact: true }).inputValue(), 'M4U opens soon', 'the unsaved text is still there');
	await save(page);

	await open(page, 'team');
	await page.getByRole('button', { name: 'Add an entry' }).click();
	await fill(page, 'Minecraft name', 'Nobody_here');
	await fill(page, 'Role (English)', 'Owner');
	await fill(page, 'Role (German)', 'Besitzer');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await page.getByText('There is no Minecraft account with this name.').waitFor();
	await fill(page, 'Minecraft name', 'lunevik');
	await page.getByRole('button', { name: 'Add an entry' }).click();
	await fill(page, 'Minecraft name', 'mossbeard', 1);
	await fill(page, 'Role (English)', 'Builder', 1);
	await page.getByRole('button', { name: 'Move up' }).click();
	await save(page);
	assert.equal(await page.getByLabel('Minecraft name').first().inputValue(), 'mossbeard');

	await open(page, 'questions');
	await page.getByRole('button', { name: 'Add an entry' }).click();
	await fill(page, 'Title (English)', 'Can I play on Bedrock?', 1);
	await fill(page, 'Title (German)', 'Kann ich mit Bedrock spielen?', 1);
	await fill(page, 'Text (English)', 'No, only Java Edition.');
	await fill(page, 'Text (German)', 'Nein, nur mit der Java Edition.');
	await save(page);

	await open(page, 'rules');
	for (const [i, [title, body]] of [['Be fair', 'No cheating and no exploits.'], ['Respect builds', 'Don’t change what others built.']].entries()) {
		await page.getByRole('button', { name: 'Add an entry' }).click();
		await fill(page, 'Title (English)', title, i);
		await fill(page, 'Text (English)', body, i);
	}
	await save(page);
	await shot(page, 'editor-rules');

	await open(page, 'imprint');
	await fill(page, 'Text (English)', '## Contact\nWrite to [us](mailto:team@example.org).\n\n- one\n- two <script>alert(1)</script>');
	await save(page);

	await open(page, 'launch');
	await fill(page, 'Discord invite', 'https://discord.gg/example');
	await page.getByLabel('The server opens').fill('2099-03-01T18:00');
	await save(page);
	await page.getByText('Planned for 1 March 2099 at 18:00.').waitFor();
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'editor-launch');
	await page.context().close();
});

for (const [name, options] of Object.entries({
	desk: {}, 'desk-dark': { colorScheme: 'dark', locale: 'de-DE' }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE' },
	'phone-dark': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' }, small: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: 'de-DE', javaScriptEnabled: false }
} as const satisfies Record<string, BrowserContextOptions>)) {
	test(`the finished pages, readable and nothing cut off: ${name}`, async () => {
		const scripts = !('javaScriptEnabled' in options);
		const page = await site.visitor(options);
		for (const path of ['', 'rules', 'imprint', 'privacy']) {
			assert.equal((await page.goto(`${site.base}/${path}`))!.status(), 200);
			if (scripts) assert.deepEqual(await lookOver(page), [], path);
			await shot(page, `site-${path || 'home'}-${name}`);
		}
		await page.goto(site.base);
		await page.locator('.world img').waitFor();
		assert.equal(await page.locator('.people li').count(), 2);
		await page.locator('summary', { hasText: 'Bedrock' }).click();
		await page.locator('.disclose__body', { hasText: 'Java Edition' }).waitFor();
		await page.context().close();
	});
}

test('editing on a phone, readable in both languages', async () => {
	const page = await person(OWNER, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE' });
	for (const part of ['headline', 'team', 'rules', 'launch']) {
		await page.goto(`${site.base}/staff/content?part=${part}`);
		await page.getByRole('button', { name: 'Vorschau' }).waitFor();
		assert.deepEqual(await lookOver(page), [], part);
		await shot(page, `editor-${part}-phone`);
	}
	await page.context().close();
});

test('text from staff is never markup, and pages without a login may be kept by nobody in between', async () => {
	const html = await (await fetch(`${site.base}/imprint`)).text();
	assert.ok(html.includes('&lt;script>alert(1)') && !html.includes('<script>alert(1)'));
	assert.match(html, /href="mailto:team@example.org"/);
	const src = /\/pictures\/[0-9a-f-]{36}/.exec(await (await fetch(site.base)).text())![0];
	const picture = await fetch(site.base + src);
	assert.equal(picture.headers.get('content-type'), 'image/webp');
	assert.match(picture.headers.get('cache-control')!, /immutable/);
	assert.equal((await fetch(`${site.base}/pictures/6f1d2a4e-8a4b-4c1e-9d55-0b6a8f1e2c3d`)).status, 404);
});

test('switch a section off, stop the launch, bring an earlier text back', async () => {
	const page = await person(OWNER);
	await open(page, 'headline');
	await page.getByRole('button', { name: 'Switch off: Questions' }).click();
	await page.getByRole('button', { name: 'Switch on: Questions' }).waitFor();
	assert.ok(!(await (await fetch(site.base)).text()).includes('Bedrock?'));
	await page.getByRole('button', { name: 'Switch on: Questions' }).click();
	await page.getByRole('button', { name: 'Switch off: Questions' }).waitFor();
	await fill(page, 'Title (English)', 'Another headline');
	await save(page);
	await page.locator('summary', { hasText: 'Earlier versions' }).click();
	await shot(page, 'editor-history');
	await page.getByRole('button', { name: 'Bring back' }).first().click();
	await page.waitForFunction(() => document.querySelector<HTMLInputElement>('#fields input[lang="en"]')?.value === 'M4U opens soon');
	assert.match(await (await fetch(site.base)).text(), /Opens on 1 March 2099/);
	await open(page, 'launch');
	await page.getByRole('button', { name: 'Stop the launch' }).click();
	await page.getByText('Stopped. The site stays on the texts from before the launch.').waitFor();
	assert.doesNotMatch(await (await fetch(site.base)).text(), /Opens on/);
	await page.getByRole('button', { name: 'Let it go ahead' }).click();
	await page.getByText('Planned for').waitFor();
	// The day comes.
	await page.getByLabel('The server opens').fill('2020-01-01T18:00');
	await save(page);
	const now = await (await fetch(site.base)).text();
	assert.match(now, /M4U is open/);
	assert.doesNotMatch(now, /M4U opens soon/);
	await page.context().close();
});

test('someone else saved first: nothing is lost or overwritten', async () => {
	const [one, two] = [await person(OWNER), await person(OWNER)];
	await open(one, 'expect'); await open(two, 'expect');
	await fill(one, 'Title (English)', 'First'); await save(one);
	await fill(two, 'Title (English)', 'Second');
	await two.getByRole('button', { name: 'Save', exact: true }).click();
	await two.getByText('Someone else saved this in the meantime.').waitFor();
	assert.equal(await two.getByLabel('Title (English)', { exact: true }).first().inputValue(), 'Second');
	assert.match(await (await fetch(site.base)).text(), />First</);
	await one.context().close(); await two.context().close();
});

test('the content can’t start: the pages show the texts the site comes with, everything else goes on', async (t) => {
	const other = new Site(3252, { ...fake.settings(services), DATABASE_URL: `sqlite:${join(folder, 'newer.db')}`, OWNER_IDS: OWNER, DATA_DIR: folder });
	await other.prepare(async ({ core }) => { await core.db.run(`UPDATE ${core.config.database.prefix}versions SET version = 99 WHERE area = 'content'`); });
	t.after(() => other.stop());
	await other.start();
	assert.deepEqual((await (await fetch(`${other.base}/api/health`)).json() as { broken: string[] }).broken, ['content']);
	assert.match(await (await fetch(other.base)).text(), /M4U opens in 2027/);
	for (const path of ['rules', 'imprint', 'apply', 'stats']) assert.equal((await fetch(`${other.base}/${path}`)).status, 200, path);
	const page = await other.person(fake, OWNER);
	assert.equal((await page.goto(`${other.base}/staff/content`))!.status(), 503);
	await page.goto(`${other.base}/staff/settings`);
	await page.getByText('A part of the website is off: content.').waitFor();
	assert.equal((await page.request.get(`${other.base}/me/data`, { maxRedirects: 0 })).headers().location, '/me#data', 'a download without a part would look complete');
	assert.ok(await other.stop());
	assert.ok(other.problems.some((p) => p.includes('newer version')), 'the log says why');
});
