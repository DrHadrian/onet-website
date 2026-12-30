/**
 * Applications, drafts and settings are private. Every one of them is filled with a word that is nowhere else; then every
 * address of the website is asked for, and every action and interface used, as a stranger and as another player. None of
 * these words may come back, and nothing may change.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { documents } from '../../scripts/demo-stats.ts';
import { Fake, snowflake } from '../../scripts/fake.ts';
import { Plugin } from '../../scripts/plugin.ts';
import { addressOf } from '../../src/lib/server/content/menu.ts';
import { FOUND } from '../../src/lib/server/search.ts';
import { Site } from './site.ts';

const DAY = 86_400_000;
const [OWNER, PLAYER, ACCEPTED, OTHER, WRITER] = [2000, 400, 700, 300, 600].map((days, i) => snowflake(Date.now() - days * DAY, i + 1));
const SECRET = 'e2e-secret-0123456789-abcdefghijklmnop';
const HIDDEN = { uuid: '99999999-2222-4333-8444-555555555555', name: 'Zzhiddenplayer' };
const folder = mkdtempSync(join(tmpdir(), 'onet-e2e-'));
const fake = new Fake();
let site: Site;
/** A real value for every [parameter] in an address. */
const values: Record<string, string> = { endpoint: 'poll', stat: 'playtime.active', size: '48', uuid: HIDDEN.uuid, name: HIDDEN.name };
/** Addresses with a parameter that means something else than elsewhere. */
const special: Record<string, () => string[]> = {
	'/apply/[form]': () => ['/apply/smp'], '/api/apply/draft/[form]': () => ['/api/apply/draft/smp'], '/staff/forms/[id]': () => [`/staff/forms/${values.form}`],
	'/menu/pictures/[id].jpg': () => [`/menu/pictures/${values.build}.jpg`],
	'/images/[id]': () => [`/images/${values.image}`], '/api/apply/images/[id]': () => [`/api/apply/images/${values.image}`], '/pictures/[id]': () => [`/pictures/${values.image}`],
	'/api/app/v1/[...path]': () => ['me', 'applications', `applications/${values.application}`, 'accounts'].map((path) => `/api/app/v1/${path}`)
};
/** Logins of the app: the owner's, and one of a player who has no rights (any more). */
const apps = { owner: '', player: '' };
const NETWORK = 'network-token-for-tests-0123456789abcdef';
/** No text of the website has them. */
const WORD = /zz(answer|server|draft|discordname|acceptedname|minecraft|first|second|comment|message|note|unsaved|removedbuilder|setting|hiddenplayer)/gi;

before(async () => {
	const services = await fake.start();
	for (const [id, name, roles] of [[OWNER, 'Adrian', []], [PLAYER, 'Zzdiscordname', []], [ACCEPTED, 'Zzacceptedname', []], [OTHER, 'Kite', []], [WRITER, 'Sanne', ['900000000000000002']]] as [string, string, string[]][]) fake.users.set(id, { id, name, roles });
	fake.accounts.set('Zzminecraft', '6').set('Zzfirst', '7').set('Zzsecond', '8');
	site = new Site(3247, { ...fake.settings(services), DATABASE_URL: process.env.E2E_DATABASE ?? `sqlite:${join(folder, 'e2e.db')}`, DATABASE_PREFIX: `e${Date.now().toString(36)}p_`, DATA_DIR: folder, OWNER_IDS: OWNER, OSTATS_SECRET: SECRET, NETWORK_TOKEN: NETWORK });
	await site.prepare(async ({ core, applications, content }) => {
		const { forms, sending, review, whitelist, t } = applications!;
		const as = async (id: string) => (await core.accounts.session(await core.accounts.signIn(fake.users.get(id)!, 'en'), 'web'))!;
		const owner = await as(OWNER);
		await core.accounts.setRoleRights(owner, { '900000000000000002': ['content'] });
		values.form = (await forms.all())[0].id;
		await forms.open(owner, values.form, true);
		const form = await forms.get('id', values.form);
		const answers = { age: 20, plans: 'Zzanswer, a harbour town with two friends. We want shops at the docks.', before: 'yes', servers: 'Zzserver', banned: 'no', agree: true };
		const send = async (id: string, minecraft: string, more = {}) => { await sending.saveDraft(id, form, { ...answers, minecraft, ...more }); return sending.send(await as(id), form); };
		values.image = await sending.addPicture(PLAYER, form, 'builds', await sharp({ create: { width: 80, height: 50, channels: 3, background: 'seagreen' } }).jpeg().toBuffer());
		values.application = await send(PLAYER, 'Zzminecraft', { builds: [values.image] });
		await review.comment(owner, values.application, 'Zzcomment');
		await review.vote(owner, await send(ACCEPTED, 'Zzfirst'), 'accept', { message: 'Zzmessage', note: 'Zznote' });
		await core.db.run(`UPDATE ${t.applications} SET effective_at = ? WHERE effective_at IS NOT NULL`, [Date.now() - 1]);
		await whitelist.request(await as(ACCEPTED), 'Zzsecond');
		await sending.saveDraft(OWNER, form, { plans: 'Zzdraft' });
		// In the menu's list without a name, and once with one that was removed again.
		const build = (await content!.addPicture(owner, await sharp({ create: { width: 1920, height: 1080, channels: 3, background: 'seagreen' } }).png().toBuffer())).id;
		for (const [i, name] of ['Zzremovedbuilder', ''].entries()) await content!.save(owner, 'menu', i, { items: [{ picture: build, builder: { name }, agreed: '2026-12-20' }] });
		values.build = addressOf(build);
		await content!.draft(owner, 'headline', { title: { en: 'Zzunsaved', de: 'Zzunsaved' }, body: { en: '', de: '' }, picture: '', alt: { en: '', de: '' } });
		apps.owner = await core.accounts.signIn(fake.users.get(OWNER)!, 'en', 'app', 'Phone');
		apps.player = await core.accounts.signIn(fake.users.get(OTHER)!, 'en', 'app', 'Phone');
		await core.db.run(`DELETE FROM ${core.t.jobs}`);
	});
	await site.start();
	await new Plugin(site.base, SECRET).full([...documents(), { kind: 'account', id: HIDDEN.uuid, doc: { ...HIDDEN, settings: { 'privacy.hide-website': 'true', note: 'Zzsetting' } } }]);
});
after(async () => {
	const stopped = await site.stop();
	fake.stop();
	rmSync(folder, { recursive: true, force: true });
	assert.ok(stopped);
	assert.deepEqual(site.problems, []);
});

const files = (which: RegExp): string[] => readdirSync('src/routes', { recursive: true, encoding: 'utf8' }).map((file) => `/${file.replaceAll('\\', '/')}`).filter((file) => which.test(file));
const routeOf = (file: string): string => file.replace(/\/\+[^/]+$/, '') || '/';
/** The addresses of a route, with real values for its parameters. */
const filled = (route: string): string[] => special[route]?.() ?? [route.replace(/\[(\w+)\]/g, (_, name: string) => {
	assert.ok(values[name], `${route}: this test needs a value for [${name}]`);
	return values[name];
})];

/** Every page and interface there is, from the folders: a new one is asked for without anyone adding it here. */
function addresses(): string[] {
	const routes = new Set(files(/\/\+(page\.svelte|server\.ts)$/).map(routeOf));
	return [...routes].filter((route) => !route.startsWith('/logout')).flatMap(filled).concat(['/stats/search?q=zz', '/api/stats/search?q=zz', `/stats/compare?a=${HIDDEN.name}&b=Amber_craft`, '/?preview', '/rules?preview', `/staff?id=${values.application}`, '/staff?q=zz', '/staff?tab=accepted', '/nothing-here']);
}
type Asks = Awaited<ReturnType<Site['visitor']>>['request'];
type Get = (path: string) => Promise<{ status: number; body: string }>;
/** Which of the words an answer has. */
const told = (body: string): string[] => [...new Set((body.match(WORD) ?? []).map((w) => w.toLowerCase()))];
async function words(get: Get): Promise<Record<string, string[]>> {
	const found: Record<string, string[]> = {};
	for (const path of addresses()) {
		const { status, body } = await get(path);
		assert.notEqual(status, 500, path);
		// What was asked for may be repeated: a name that isn't found, or where to go after the login.
		const words = told(body).filter((w) => !decodeURIComponent(path).toLowerCase().includes(w));
		if (words.length > 0) found[path] = words;
	}
	return found;
}
const browser = async (id: string): Promise<Get> => {
	const page = await site.person(fake, id);
	return async (path) => { const answer = await page.request.get(site.base + path, { maxRedirects: 0 }); return { status: answer.status(), body: await answer.text() }; };
};

test('a stranger finds none of it, on any page, in any search, through any interface', async () => {
	assert.deepEqual(await words(async (path) => { const answer = await fetch(site.base + path, { redirect: 'manual' }); return { status: answer.status, body: await answer.text() }; }), {});
	const image = await fetch(`${site.base}/images/${values.image}`, { redirect: 'manual' });
	assert.ok(!(image.headers.get('content-type') ?? '').startsWith('image/jpeg') && image.status !== 200, 'pictures of an application are private too');
});

test('the menu’s addresses answer anyone, but only with the picture and its name', async () => {
	const answer = await fetch(`${site.base}/menu/picture.json`);
	assert.deepEqual(await answer.json(), { version: 1, builder: '', picture: `${site.base}/menu/pictures/${values.build}.jpg` });
	assert.equal((await fetch(`${site.base}/menu/pictures/${values.build}.jpg`)).status, 200);
	// Names of earlier versions are for people who may edit the content.
	const list = '/staff/content?part=menu';
	const player = await (await browser(OTHER))(list);
	assert.deepEqual([player.status, told(player.body)], [403, []]);
	assert.deepEqual(told((await (await browser(WRITER))(list)).body), ['zzremovedbuilder']);
});

test('neither does another player, nor staff who may only edit texts', async () => {
	for (const id of [OTHER, WRITER]) {
		const get = await browser(id);
		assert.deepEqual(await words(get), {}, fake.users.get(id)!.name);
		assert.notEqual((await get(`/images/${values.image}`)).status, 200);
	}
});

/** An action answers a browser with the whole page, and a script with its result alone. */
type Call = { method: string; path: string; accept: string };
/** Every action of every page and every interface that changes something, from the code itself. The app's have a test of their own. */
async function changes(): Promise<Call[]> {
	const found: Call[] = [];
	for (const file of files(/\/\+(page\.server|server)\.ts$/)) {
		const route = routeOf(file);
		if (route === '/logout' || route.startsWith('/api/app/')) continue;
		const code = await import(pathToFileURL(resolve(`src/routes${file}`)).href) as { actions?: object; [method: string]: unknown };
		for (const path of filled(route)) {
			for (const name of Object.keys(code.actions ?? {})) for (const accept of ['text/html', 'application/json']) found.push({ method: 'POST', path: name === 'default' ? path : `${path}?/${name}`, accept });
			for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) if (method in code) found.push({ method, path, accept: '*/*' });
		}
	}
	return found;
}
/** What the actions ask for, all about somebody else's things. */
const fields = () => ({ id: values.application, uuid: HIDDEN.uuid, name: 'x', page: '1', version: '1', comment: '1', entry: '1', text: 'Hello', setting: 'privacy.hide-website', value: 'false', token: 'x' });
/** What staff and the network know: it must be the same after someone without rights tried everything. */
async function state(): Promise<unknown[]> {
	const read = async (path: string, token: string) => (await fetch(site.base + path, { headers: { authorization: `Bearer ${token}` } })).json() as Promise<unknown>;
	return Promise.all([read(`/api/app/v1/applications/${values.application}`, apps.owner), read('/api/app/v1/applications?status=accepted', apps.owner), read('/api/app/v1/me', apps.owner), read('/api/network/accepted', NETWORK)]);
}

test('no action and no interface gives them away or changes them, without a login or without the right', async () => {
	const [all, before] = [await changes(), await state()];
	for (const path of ['/me?/withdraw', '/staff?/comment', '/staff/settings?/roles', '/api/apply/images', `/api/apply/images/${values.image}`, '/api/server/poll']) assert.ok(all.some((c) => c.path === path), `${path} is among them`);
	const stranger = (await site.visitor()).request;
	for (const id of [null, OTHER, WRITER]) {
		const request = id === null ? stranger : (await site.person(fake, id)).request;
		for (const { method, path, accept } of all) {
			const who = `${method} ${path} (${accept}) as ${id === null ? 'a stranger' : fake.users.get(id)!.name}`;
			const answer = await request.fetch(site.base + path, { method, form: fields(), headers: { origin: site.base, accept }, maxRedirects: 0 });
			const body = await answer.text();
			assert.deepEqual(told(body), [], who);
			assert.notEqual(answer.status(), 500, who);
			if (!path.startsWith('/staff')) continue;
			if (id === null) assert.match(answer.headers().location ?? (JSON.parse(body) as { location: string }).location, /^\/login\?/, who);
			else if (id !== WRITER || !path.startsWith('/staff/content')) assert.equal(answer.status(), 403, who);
		}
	}
	assert.deepEqual(await state(), before);
});

test('the app’s interface and the whitelist answer nobody without their own token, whatever else they have', async () => {
	const one = `applications/${values.application}`;
	const calls: [method: string, path: string, body?: object][] = [
		['GET', 'me'], ['GET', 'stack'], ['GET', 'applications'], ['GET', 'applications?status=accepted'], ['GET', 'applications?q=zz'], ['GET', one], ['GET', `images/${values.image}`], ['PUT', 'device', { token: null }],
		['POST', `${one}/later`, { on: false }], ['POST', `${one}/comments`, { text: 'Hello' }], ['DELETE', `${one}/comments/1`], ['POST', `${one}/vote`, { vote: 'accept' }], ['POST', `${one}/undo`], ['POST', `${one}/reopen`], ['DELETE', 'session']
	];
	const ask = (request: Asks, [method, path, body]: (typeof calls)[number], token?: string) => request.fetch(`${site.base}/api/app/v1/${path}`, { method, data: body, headers: token === undefined ? {} : { authorization: `Bearer ${token}` } });
	const before = await state();
	const [stranger, owner] = [(await site.visitor()).request, (await site.person(fake, OWNER)).request];
	// Nothing; something made up; a login of someone without rights; and the website login of the owner, which counts for nothing here.
	for (const [who, request, token] of [['nobody', stranger], ['made up', stranger, 'A'.repeat(43)], ['a player', stranger, apps.player], ['the owner’s browser', owner]] as [string, Asks, string?][]) {
		for (const call of calls) {
			const answer = await ask(request, call, token);
			assert.equal(answer.status(), 401, `${call[0]} ${call[1]} as ${who}`);
			assert.deepEqual(await answer.json(), { error: 'login' });
		}
		const list = await request.fetch(`${site.base}/api/network/accepted`, { headers: token === undefined ? {} : { authorization: `Bearer ${token}` } });
		assert.equal(list.status(), 401, `the whitelist as ${who}`);
		assert.deepEqual(await list.json(), { error: 'unauthorized' });
	}
	assert.deepEqual(await state(), before);
	// With the right login the same calls do answer, so the refusals above mean something.
	for (const call of calls.slice(0, 9)) assert.equal((await ask(stranger, call, apps.owner)).status(), 200, `${call[0]} ${call[1]} as the owner`);
	assert.ok(told(await (await ask(stranger, calls[8], apps.owner)).text()).includes('zzanswer'), 'and a change answers with the application');
});

test('the words are really there: whoever may see them does', async () => {
	const owner = Object.values(await words(await browser(OWNER))).flat();
	for (const word of ['zzanswer', 'zzserver', 'zzminecraft', 'zzdiscordname', 'zzcomment', 'zzsecond', 'zzdraft', 'zzunsaved']) assert.ok(owner.includes(word), word);
	const own = Object.values(await words(await browser(PLAYER))).flat();
	assert.ok(own.includes('zzanswer') && !own.includes('zzcomment'), 'their own answers, but not what staff say about them');
	const accepted = Object.values(await words(await browser(ACCEPTED))).flat();
	assert.ok(accepted.includes('zzmessage') && !accepted.includes('zznote'), 'the message, but not the note for staff');
});

test('search engines are sent to five pages and told to leave everything else out', async () => {
	const answer = await fetch(`${site.base}/robots.txt`);
	assert.match(await answer.text(), new RegExp(`Sitemap: ${site.base}/sitemap.xml`));
	const listed = [...(await (await fetch(`${site.base}/sitemap.xml`)).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
	assert.deepEqual(listed, FOUND.map((path) => site.base + path));
	for (const path of addresses()) {
		const { headers } = await fetch(site.base + path, { redirect: 'manual' });
		assert.equal(headers.get('x-robots-tag'), FOUND.includes(path.split('?')[0]) ? null : 'noindex', path);
	}
});
