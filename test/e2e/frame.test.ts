/** The frame of every page: header, menus, language, colours, errors, headers. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { colours, BASE } from '../../src/lib/kit/colours.ts';
import { lookOver, shot, Site } from './site.ts';

const site = new Site(3211, { DEMO: '1', DATABASE_URL: 'sqlite::memory:' });
before(() => site.start());
after(async () => {
	assert.ok(await site.stop(), 'the server stops when asked');
	assert.deepEqual(site.problems, []);
});

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const SMALL = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };

for (const [name, options] of Object.entries({
	desk: {}, 'desk-dark': { colorScheme: 'dark' }, 'desk-de': { locale: 'de-DE' }, phone: PHONE, 'phone-dark': { ...PHONE, colorScheme: 'dark', locale: 'de-DE' }, small: { ...SMALL, locale: 'de-DE' }
} as const)) {
	test(`readable, nothing cut off: ${name}`, async () => {
		const page = await site.visitor(options);
		for (const [path, file] of [['/', 'home'], ['/kit', 'kit'], ['/nothing-here', 'missing']]) {
			await page.goto(site.base + path);
			assert.deepEqual(await lookOver(page), [], path);
			await shot(page, `${file}-${name}`);
		}
		await page.context().close();
	});
}

test('language and colours are chosen in the display menu and stay', async () => {
	const page = await site.visitor();
	await page.goto(site.base);
	const display = page.locator('summary', { hasText: 'Display' });
	assert.equal(await display.getAttribute('title'), 'Display');
	await display.click();
	await shot(page, 'display-open');
	await page.getByText('Deutsch', { exact: true }).click();
	await page.getByRole('heading', { name: 'M4U startet 2027' }).waitFor();
	assert.equal(await page.locator('html').getAttribute('lang'), 'de');
	await page.locator('summary', { hasText: 'Anzeige' }).click();
	await page.getByText('Dunkel', { exact: true }).click();
	await page.locator('html[data-mode="dark"]').waitFor();
	const paper = colours(BASE, true).paper;
	assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'), paper, 'the browser bar follows');
	await page.goto(`${site.base}/kit`);
	assert.equal(await page.locator('html').getAttribute('data-mode'), 'dark');
	await page.context().close();
});

test('phone: one menu at a time, and it works without scripts', async () => {
	const page = await site.visitor({ ...PHONE, javaScriptEnabled: false });
	await page.goto(site.base);
	await page.locator('summary', { hasText: 'Menu' }).click();
	await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).waitFor();
	await page.locator('summary', { hasText: 'Display' }).click();
	assert.equal(await page.locator('details[open]').count(), 1);
	await page.getByText('Deutsch', { exact: true }).click();
	await page.getByRole('button', { name: 'Save' }).click();
	await page.getByRole('heading', { name: 'M4U startet 2027' }).waitFor();
	await page.context().close();
});

test('keyboard: the skip link comes first, focus can be seen', async () => {
	const page = await site.visitor();
	await page.goto(site.base);
	await page.keyboard.press('Tab');
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Skip to content');
	await page.keyboard.press('Tab');
	assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle), 'none');
	await page.context().close();
});

test('headers, other sites, and what link previews show', async () => {
	const home = await fetch(site.base);
	assert.match(home.headers.get('content-security-policy') ?? '', /default-src 'self'.*frame-ancestors 'none'/);
	assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
	assert.match(await home.text(), new RegExp(`og:image" content="${site.base}/preview.png"`));
	const picture = await fetch(`${site.base}/preview.png`);
	assert.equal(picture.headers.get('content-type'), 'image/png');
	assert.ok((await picture.arrayBuffer()).byteLength > 3000);
	const send = (origin?: string) => fetch(`${site.base}/prefs`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(origin ? { origin } : {}) }, body: 'lang=de&back=//evil.example' });
	assert.equal((await send('https://evil.example')).status, 403);
	assert.equal((await send()).status, 403);
	const ok = await send(site.base);
	assert.equal(ok.status, 303);
	assert.equal(ok.headers.get('location'), '/');
	assert.equal((await fetch(`${site.base}/nothing-here`)).status, 404);
});

test('an empty ORIGIN counts as not set, and /kit is only in the demo', async () => {
	const other = new Site(3212, { ORIGIN: '', DATABASE_URL: 'sqlite::memory:' });
	await other.start();
	assert.equal((await fetch(`${other.base}/kit`)).status, 404);
	assert.equal((await fetch(`${other.base}/prefs`, { method: 'POST', redirect: 'manual', headers: { origin: other.base, 'content-type': 'application/x-www-form-urlencoded' }, body: 'lang=de' })).status, 303);
	assert.ok(await other.stop());
	assert.deepEqual(other.problems, []);
});
