/** A player applies: how to get in, the form with everything in it, sending, and following the result. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import sharp from 'sharp';
import { Fake, snowflake } from '../../scripts/fake.ts';
import type { Site as Logic } from '../../src/lib/server/site.ts';
import { everyLook, lookOver, shot, Site } from './site.ts';

const DAY = 86_400_000;
const [OWNER, PLAYER, OTHER, GUEST] = [2000, 400, 9, 300].map((days, i) => snowflake(Date.now() - days * DAY, i + 1));
const folder = mkdtempSync(join(tmpdir(), 'onet-e2e-'));
const picture = join(folder, 'harbour.jpg');
const fake = new Fake();
let site: Site;

async function prepare(logic: Logic): Promise<void> {
	const owner = (await logic.core.accounts.session(await logic.core.accounts.signIn({ id: OWNER, name: 'Adrian' }, 'en'), 'web'))!;
	await logic.applications!.forms.open(owner, (await logic.applications!.forms.all())[0].id, true);
	await logic.content!.save(owner, 'launch', 0, { at: '', discord: 'https://discord.example/onet', address: '' });
}

before(async () => {
	const services = await fake.start();
	for (const [id, name] of [[OWNER, 'Adrian'], [PLAYER, 'Lune'], [OTHER, 'Kite'], [GUEST, 'Fern']]) fake.users.set(id, { id, name, roles: id === GUEST ? null : [] });
	await sharp({ create: { width: 800, height: 500, channels: 3, background: 'seagreen' } }).jpeg().toFile(picture);
	writeFileSync(join(folder, 'notes.png'), 'this is not a picture');
	site = new Site(3240, {
		...fake.settings(services), DATABASE_URL: process.env.E2E_DATABASE ?? `sqlite:${join(folder, 'e2e.db')}`, DATABASE_PREFIX: `e${Date.now().toString(36)}a_`, DATA_DIR: folder,
		OWNER_IDS: OWNER
	});
	await site.prepare(prepare);
	await site.start();
});
after(async () => {
	const stopped = await site.stop();
	fake.stop();
	rmSync(folder, { recursive: true, force: true });
	assert.ok(stopped, 'the server stops when asked');
	assert.deepEqual(site.problems.filter((p) => !p.includes('Could not check who is on Discord')), []);
});

const saved = (page: Page) => page.waitForResponse((r) => r.url().includes('/api/apply/draft/') && r.status() === 204);
const next = (page: Page) => page.getByRole('button', { name: /^Next page/ }).click();

test('/apply says how to get in and shows what is open', async () => {
	const page = await site.visitor();
	await page.goto(site.base);
	await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Apply' }).click();
	await page.getByRole('heading', { name: 'Apply to o-net' }).waitFor();
	assert.equal(await page.locator('.numbered > li').count(), 3);
	assert.equal(await page.getByRole('link', { name: 'Join the Discord' }).getAttribute('href'), 'https://discord.example/onet');
	await everyLook(page, 'apply');
	await page.getByRole('link', { name: 'Apply: Join M4U' }).click();
	await page.getByRole('link', { name: 'Log in to apply' }).waitFor();
	await everyLook(page, 'form-stranger');
	fake.current = PLAYER;
	await page.getByRole('link', { name: 'Log in to apply' }).click();
	await page.getByRole('link', { name: 'Log in with Discord' }).click();
	await page.getByLabel('Your Minecraft name').waitFor();
	assert.equal((await page.goto(`${site.base}/apply/nothing`))!.status(), 404);
	await page.context().close();
});

test('nothing is open: /apply says so, and there is no invite to show', async () => {
	const closed = new Site(3241, { DATABASE_URL: 'sqlite::memory:' });
	await closed.start();
	const page = await closed.visitor();
	await page.goto(`${closed.base}/apply`);
	await page.getByRole('heading', { name: 'No applications are open at the moment' }).waitFor();
	assert.equal(await page.getByRole('link', { name: 'Join the Discord' }).count(), 0);
	await everyLook(page, 'apply-none');
	await page.goto(`${closed.base}/apply/smp`);
	await page.getByRole('heading', { name: 'This form is closed at the moment' }).waitFor();
	await everyLook(page, 'form-closed');
	assert.ok(await closed.stop());
	assert.deepEqual(closed.problems, []);
});

test('the form: checks, conditions, pictures, saved answers, sending', async () => {
	const page = await site.person(fake, PLAYER);
	await page.getByText('You haven’t applied for anything yet.').waitFor();
	await page.goto(`${site.base}/apply/smp`);
	await page.getByText('We ask because many players are 16 to 20').waitFor();
	await page.getByRole('button', { name: 'Next page: Playing on M4U' }).click();
	await page.getByText('Some answers need a change').waitFor();
	assert.equal(await page.getByText('Please answer this question.').count(), 2);
	await page.waitForFunction(() => document.activeElement?.getAttribute('name') === 'a.minecraft'); // the first problem has the focus
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'form-problems');
	await page.getByLabel('Your Minecraft name').fill('NobodyHere');
	await page.getByLabel('How old are you?').fill('17');
	await next(page);
	await page.getByLabel('What do you want to do on M4U?').fill('Build a harbour town with two friends. We want shops at the docks.');
	assert.equal(await page.getByLabel('Which servers?').count(), 0);
	await page.getByLabel('Yes').check();
	const typed = saved(page);
	await page.getByLabel('Which servers?').fill('Old Harbour SMP');
	await typed;

	const uploaded = saved(page);
	await page.locator('input[type=file]').setInputFiles([join(folder, 'notes.png'), picture]);
	await page.getByText('“notes.png” can’t be used').waitFor();
	await page.getByRole('img', { name: 'Picture 1' }).waitFor();
	await uploaded;
	const drop = (where: string, names: string[]) => page.evaluate(async ([selector, base64, list]) => {
		const bytes = Uint8Array.from(atob(base64 as string), (c) => c.charCodeAt(0));
		const dataTransfer = new DataTransfer();
		for (const name of list) dataTransfer.items.add(new File([bytes], name, { type: 'image/jpeg' }));
		const target = document.querySelector(selector as string)!;
		const over = new DragEvent('dragover', { dataTransfer, bubbles: true, cancelable: true });
		target.dispatchEvent(over);
		await new Promise(requestAnimationFrame);
		const lit = document.querySelector('.upload--over') !== null;
		const dropped = new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true });
		target.dispatchEvent(dropped);
		return { lit, kept: over.defaultPrevented && dropped.defaultPrevented };
	}, [where, readFileSync(picture).toString('base64'), names] as const);
	assert.deepEqual(await drop('h1', ['beside.jpg']), { lit: false, kept: true }, 'a drop beside the box must not leave the form');
	assert.deepEqual(await drop('.upload', ['dragged.jpg']), { lit: true, kept: true });
	await page.getByRole('img', { name: 'Picture 2' }).waitFor();
	assert.equal(await page.getByRole('img', { name: 'Picture 3' }).count(), 0, 'only the one in the box was uploaded');
	assert.equal(await page.locator('.upload--over').count(), 0);
	await drop('.upload', ['1.jpg', '2.jpg', '3.jpg', '4.jpg']);
	await page.getByText('Only 4 pictures fit here.').waitFor();
	await page.getByText('Uploading…').waitFor({ state: 'detached' });
	let removed = saved(page);
	for (let left = 4; left > 1; left--) {
		removed = saved(page);
		await page.getByRole('button', { name: `Remove picture ${left}` }).click();
	}
	await removed;
	await page.reload();
	assert.equal(await page.getByLabel('Which servers?').inputValue(), 'Old Harbour SMP', 'typed answers survive a reload');
	await page.getByRole('img', { name: 'Picture 1' }).waitFor();
	assert.equal(await page.getByRole('img', { name: 'Picture 2' }).count(), 0);
	await everyLook(page, 'form');
	await next(page);
	await page.getByRole('heading', { name: 'Rules', exact: true }).waitFor();
	await page.getByLabel('No').check();
	await page.getByLabel(/I have read the server rules/).check();
	await page.getByRole('button', { name: 'Send application' }).click();
	await page.getByText('There is no Java account with this name').waitFor();
	await page.getByLabel('Your Minecraft name').fill('lunevik');
	await next(page);
	await page.getByRole('heading', { name: 'Playing on M4U' }).waitFor();
	await next(page);
	await page.getByRole('button', { name: 'Send application' }).click();
	await page.getByText('Your application is in.').waitFor();
	await page.getByText('Waiting', { exact: true }).waitFor();
	await page.getByText('My answers').click();
	await page.getByText('Old Harbour SMP').waitFor();
	assert.equal(await page.getByRole('img', { name: 'Picture 1' }).evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth)), 800);
	await shot(page, 'me-answers');
	await everyLook(page, 'me-waiting');
	await page.goto(`${site.base}/apply/smp`);
	await page.getByRole('heading', { name: 'You already applied' }).waitFor();
	await everyLook(page, 'form-active');
	const data = await (await page.request.get(`${site.base}/me/data`)).json() as { applications: { sent: unknown[] } };
	assert.equal(data.applications.sent.length, 1);
	await page.context().close();
});

test('on a phone in German, without JavaScript', async () => {
	const page = await site.person(fake, OTHER, { locale: 'de-DE', viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
	await page.goto(`${site.base}/apply/smp`);
	await page.getByLabel('Dein Minecraft-Name').fill('kitebox');
	await page.getByLabel('Wie alt bist du?').fill('16');
	await page.getByRole('button', { name: 'Nächste Seite: Spielen auf M4U' }).click();
	await page.getByLabel('Was hast du auf M4U vor?').fill('Kurz');
	await page.getByRole('button', { name: /^Nächste Seite/ }).click();
	await page.getByText('Schreib mindestens 40 Zeichen.').waitFor();
	await shot(page, 'form-no-script');
	await page.getByLabel('Was hast du auf M4U vor?').fill('Ich möchte mit Freunden eine Brücke über den großen Fluss bauen.');
	await page.getByLabel('Ja').check();
	await page.getByRole('button', { name: /^Nächste Seite/ }).click();
	await page.getByLabel('Auf welchen Servern?').fill('Keiner, der noch läuft');
	await page.getByRole('button', { name: /^Nächste Seite/ }).click();
	await page.getByLabel('Ja').check();
	await page.getByLabel(/Serverregeln gelesen/).check();
	await page.getByRole('button', { name: 'Bewerbung abschicken' }).click();
	await page.getByLabel('Was ist passiert?').fill('Ein Missverständnis, hat sich geklärt.');
	await page.getByRole('button', { name: 'Bewerbung abschicken' }).click();
	await page.getByText('Deine Bewerbung ist da.').waitFor();
	await page.getByRole('button', { name: 'Bewerbung zurückziehen' }).click();
	await page.getByText('Zurückgezogen', { exact: true }).waitFor();
	await page.goto(`${site.base}/apply/smp`);
	await page.getByLabel('Dein Minecraft-Name').waitFor(); // may apply again
	await page.context().close();
});

test('who isn’t on our Discord joins first; if Discord is away, it goes later. The answers stay', async () => {
	const page = await site.person(fake, GUEST);
	await page.goto(`${site.base}/apply/smp`);
	await page.getByLabel('Your Minecraft name').fill('Fernweh_');
	await page.getByLabel('How old are you?').fill('19');
	await next(page);
	await page.getByLabel('What do you want to do on M4U?').fill('Explore every biome and draw a map of it for the others.');
	await page.getByLabel('No').check();
	await next(page);
	await page.getByRole('heading', { name: 'Rules', exact: true }).waitFor();
	await page.getByLabel('No').check();
	await page.getByLabel(/I have read the server rules/).check();
	const send = page.getByRole('button', { name: 'Send application' });
	await send.click();
	await page.getByRole('alert').getByText('Join our Discord first, then send it. Your answers are saved.').waitFor();
	assert.equal(await page.getByRole('alert').getByRole('link', { name: 'Join the Discord' }).getAttribute('href'), 'https://discord.example/onet');
	await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'alert');
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'form-not-member');
	fake.discordDown = true;
	await send.click();
	await page.getByRole('alert').getByText('Try it again in a few minutes.').waitFor();
	fake.discordDown = false;
	fake.users.get(GUEST)!.roles = [];
	await send.click();
	await page.getByText('Your application is in.').waitFor();
	await page.context().close();
});

test('strangers learn nothing: the same answer for what exists and what doesn’t', async () => {
	const player = await site.person(fake, PLAYER);
	await player.getByText('My answers').click();
	const address = await player.getByRole('img', { name: 'Picture 1' }).getAttribute('src');
	const other = await site.person(fake, OTHER);
	const missing = `/images/${crypto.randomUUID()}`;
	for (const path of [address, missing]) {
		assert.equal((await fetch(site.base + path)).status, 404);
		assert.equal((await other.request.get(site.base + path)).status(), 404);
	}
	assert.equal((await player.request.get(site.base + address)).status(), 200);
	const post = (path: string) => fetch(site.base + path, { method: 'POST', headers: { origin: site.base }, body: 'x' });
	assert.equal((await post('/api/apply/images?form=smp&field=builds')).status, 401);
	assert.equal((await post('/api/apply/draft/smp')).status, 401);
	const big = await other.request.post(`${site.base}/api/apply/images?form=smp&field=builds`, { headers: { origin: site.base, 'content-type': 'application/octet-stream' }, data: Buffer.alloc(8 * 1024 * 1024 + 1) });
	assert.equal(big.status(), 413);
	await player.context().close(); await other.context().close();
});
