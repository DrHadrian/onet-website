/**
 * Applications, drafts and settings are private. Every one of them is filled with a word that is nowhere else; then every
 * address of the website is asked for as a stranger and as another player, and none of these words may come back.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { documents } from '../../scripts/demo-stats.ts';
import { Fake, snowflake } from '../../scripts/fake.ts';
import { Plugin } from '../../scripts/plugin.ts';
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
	'/images/[id]': () => [`/images/${values.image}`], '/api/apply/images/[id]': () => [`/api/apply/images/${values.image}`], '/pictures/[id]': () => [`/pictures/${values.image}`],
	'/api/app/v1/[...path]': () => ['me', 'applications', `applications/${values.application}`, 'accounts'].map((path) => `/api/app/v1/${path}`)
};
/** No text of the website has them. */
const WORD = /zz(answer|server|draft|discordname|acceptedname|minecraft|first|second|comment|message|note|unsaved|setting|hiddenplayer)/gi;

before(async () => {
	const services = await fake.start();
	for (const [id, name, roles] of [[OWNER, 'Adrian', []], [PLAYER, 'Zzdiscordname', []], [ACCEPTED, 'Zzacceptedname', []], [OTHER, 'Kite', []], [WRITER, 'Sanne', ['900000000000000002']]] as [string, string, string[]][]) fake.users.set(id, { id, name, roles });
	fake.accounts.set('Zzminecraft', '6').set('Zzfirst', '7').set('Zzsecond', '8');
	site = new Site(3247, { ...fake.settings(services), DATABASE_URL: process.env.E2E_DATABASE ?? `sqlite:${join(folder, 'e2e.db')}`, DATABASE_PREFIX: `e${Date.now().toString(36)}p_`, DATA_DIR: folder, OWNER_IDS: OWNER, OSTATS_SECRET: SECRET, NETWORK_TOKEN: 'network-token-for-tests-0123456789abcdef' });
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
		await content!.draft(owner, 'headline', { title: { en: 'Zzunsaved', de: 'Zzunsaved' }, body: { en: '', de: '' }, picture: '', alt: { en: '', de: '' } });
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

/** Every page and interface there is, from the folders: a new one is asked for without anyone adding it here. */
function addresses(): string[] {
	const files = readdirSync('src/routes', { recursive: true, encoding: 'utf8' }).map((file) => `/${file.replaceAll('\\', '/')}`);
	const routes = new Set(files.filter((file) => /\/\+(page\.svelte|server\.ts)$/.test(file)).map((file) => file.replace(/\/\+[^/]+$/, '') || '/'));
	return [...routes].filter((route) => !route.startsWith('/logout')).flatMap((route) => special[route]?.() ?? [route.replace(/\[(\w+)\]/g, (_, name: string) => {
		assert.ok(values[name], `${route}: this test needs a value for [${name}]`);
		return values[name];
	})]).concat(['/stats/search?q=zz', '/api/stats/search?q=zz', `/stats/compare?a=${HIDDEN.name}&b=Amber_craft`, '/?preview', '/rules?preview', `/staff?id=${values.application}`, '/staff?q=zz', '/staff?tab=accepted', '/nothing-here']);
}
type Get = (path: string) => Promise<{ status: number; body: string }>;
async function words(get: Get): Promise<Record<string, string[]>> {
	const found: Record<string, string[]> = {};
	for (const path of addresses()) {
		const { status, body } = await get(path);
		assert.notEqual(status, 500, path);
		// What was asked for may be repeated: a name that isn't found, or where to go after the login.
		const told = [...new Set((body.match(WORD) ?? []).map((w) => w.toLowerCase()))].filter((w) => !decodeURIComponent(path).toLowerCase().includes(w));
		if (told.length > 0) found[path] = told;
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

test('neither does another player, nor staff who may only edit texts', async () => {
	for (const id of [OTHER, WRITER]) {
		const get = await browser(id);
		assert.deepEqual(await words(get), {}, fake.users.get(id)!.name);
		assert.notEqual((await get(`/images/${values.image}`)).status, 200);
	}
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
