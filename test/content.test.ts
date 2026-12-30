import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { hasContent, PART_IDS, readPart, shapeOf, type Part } from '../src/lib/content.ts';
import { keys } from '../src/lib/i18n/index.ts';
import { linkable, rich } from '../src/lib/rich.ts';
import { fallback, type Content } from '../src/lib/server/content/index.ts';
import { DEFAULTS } from '../src/lib/server/content/defaults.ts';
import { published } from '../src/lib/server/site.ts';
import { momentIn } from '../src/lib/zone.ts';
import { BACKENDS, DAY, HELPER, MINUTE, OWNER, PLAYER, refused, ROLE_SUP, world, type World } from './helpers.ts';

const text = (en: string, de = en) => ({ en, de });
const picture = (red = 40) => sharp({ create: { width: 320, height: 200, channels: 3, background: { r: red, g: 90, b: 60 } } }).withExif({ IFD0: { Copyright: 'secret-place' } }).jpeg().toBuffer();

for (const backend of BACKENDS) describe(`content on ${backend.name}`, () => {
	let w: World;
	let content: Content;
	beforeEach(async () => { w = await world(backend.url); content = w.site.content!; });
	const it = (name: string, run: () => Promise<void>) => test(name, async () => { try { await run(); } finally { await w.close(); } });
	const version = async (id: 'team' | 'rules' | 'headline' | 'launch') => (await content.parts(await w.as(OWNER)))[id].version;

	it('starts with the texts that come with the site; empty and switched-off parts are not shown', async () => {
		const p = await content.published();
		assert.deepEqual(p.shown, ['join', 'expect', 'week']);
		assert.equal(p.parts.headline.title.de, 'M4U startet 2027');
		assert.deepEqual(p.launch, { at: null, stopped: false, open: false, discord: '', address: '' });
	});

	it('only people with the right may change anything', async () => {
		const player = await w.as(PLAYER);
		const image = await picture();
		const tries = [() => content.save(player, 'headline', 0, DEFAULTS.headline), () => content.show(player, 'team', false), () => content.draft(player, 'headline', {}), () => content.bringBack(player, 'headline', 1), () => content.addPicture(player, image), () => content.parts(player), () => content.history(player, 'headline')];
		for (const run of tries) await assert.rejects(run(), refused('forbidden'));
		await w.site.core.accounts.setRoleRights(await w.as(OWNER), { [ROLE_SUP]: ['content'] });
		await content.save(await w.as(HELPER), 'headline', 0, { ...DEFAULTS.headline, title: text('Hello') });
		assert.equal((await content.published()).parts.headline.title.en, 'Hello');
	});

	it('two editors never overwrite each other', async () => {
		const owner = await w.as(OWNER);
		await content.save(owner, 'rules', 0, { items: [{ title: text('One'), body: text('') }] });
		await assert.rejects(content.save(owner, 'rules', 0, { items: [] }), refused('conflict'));
		await content.save(owner, 'rules', 1, { items: [{ title: text('Two'), body: text('') }] });
		assert.equal((await content.published()).parts.rules.items[0].title.en, 'Two');
		assert.equal((await content.published()).rulesChanged, w.clock.now);
	});

	it('an earlier version can be brought back, as a new one', async () => {
		const owner = await w.as(OWNER);
		for (const [i, title] of ['One', 'Two', 'Three'].entries()) await content.save(owner, 'headline', i, { ...DEFAULTS.headline, title: text(title) });
		const history = await content.history(owner, 'headline');
		assert.equal(history.length, 3);
		assert.equal(history[0].by, 'Adrian');
		await content.bringBack(owner, 'headline', history[2].id);
		assert.equal((await content.published()).parts.headline.title.en, 'One');
		assert.equal(await version('headline'), 4);
		await assert.rejects(content.bringBack(owner, 'rules', history[2].id), refused('not-found'), 'not into another part');
	});

	it('front page parts are switched on and off; other parts can’t be', async () => {
		const owner = await w.as(OWNER);
		await content.save(owner, 'events', 0, { title: text('Seasons'), items: [{ title: text('Dragon Night'), body: text(''), day: '2027-10-31' }] });
		assert.ok(!(await content.published()).shown.includes('events'), 'off until someone switches it on');
		await content.show(owner, 'events', true);
		await content.show(owner, 'join', false);
		assert.deepEqual((await content.published()).shown, ['expect', 'events', 'week']);
		await assert.rejects(content.show(owner, 'rules', false), refused('invalid'));
		await content.show(owner, 'join', true);
		assert.equal((await content.published()).shown[0], 'join');
		assert.equal((await w.site.core.history(owner))[0].action, 'content.on');
	});

	it('unsaved changes show only in the preview of whoever made them', async () => {
		const owner = await w.as(OWNER);
		await content.draft(owner, 'headline', { ...DEFAULTS.headline, title: text('Secret plan') });
		assert.equal((await content.published(owner)).parts.headline.title.en, 'Secret plan');
		assert.equal((await content.published()).parts.headline.title.en, 'M4U opens in 2027');
		assert.equal((await content.published(await w.as(PLAYER))).parts.headline.title.en, 'M4U opens in 2027');
		await content.save(owner, 'headline', 0, { ...DEFAULTS.headline, title: text('Said') });
		assert.equal((await content.published(owner)).parts.headline.title.en, 'Said', 'saving ends the preview');
	});

	it('the launch happens by itself, can be stopped, and goes on', async () => {
		const owner = await w.as(OWNER);
		await content.save(owner, 'launch', 0, { at: '2027-01-11T18:00', discord: 'https://discord.gg/example', address: 'play.o-net.live' });
		const now = async () => (await content.published()).launch;
		assert.equal((await now()).at, Date.UTC(2027, 0, 11, 17), 'German winter time');
		assert.equal((await now()).open, false);
		await content.show(owner, 'launch', false);
		w.clock.now += DAY + 7 * 60 * MINUTE;
		assert.deepEqual([(await now()).open, (await now()).stopped], [false, true]);
		await content.show(owner, 'launch', true);
		assert.equal((await now()).open, true);
	});

	it('team: names become accounts, wrong names are refused, and Mojang may be away', async () => {
		const owner = await w.as(OWNER);
		const team = (name: string) => ({ title: text('Team'), items: [{ player: { name, uuid: null }, role: text('Owner') }] });
		await assert.rejects(content.save(owner, 'team', 0, team('Nobody_here')), refused('invalid'));
		await content.save(owner, 'team', 0, team('lunevik'));
		const member = (await content.published()).parts.team.items[0].player;
		assert.equal(member.name, 'Lunevik');
		assert.equal(await w.site.showsHead(member.uuid!, null), true);
		w.fake.mojangDown = true;
		await content.save(owner, 'team', 1, team('mossbeard'));
		assert.equal((await content.published()).parts.team.items[0].player.uuid, null, 'saved, the head comes later');
		assert.equal(await w.site.showsHead(member.uuid!, null), false, 'no longer on the page');
		w.fake.mojangDown = false;
		w.clock.now += 6 * MINUTE;
		await w.site.core.jobs.work();
		assert.notEqual((await content.published()).parts.team.items[0].player.uuid, null);
	});

	it('pictures lose their hidden data, only real ones are taken, unused ones go', async () => {
		const owner = await w.as(OWNER);
		const { id, width } = await content.addPicture(owner, await picture());
		assert.equal(width, 320);
		assert.ok(!(await content.picture(id))!.includes('secret-place'));
		await assert.rejects(content.addPicture(owner, Buffer.from('<svg onload="x"/>')), refused('picture'));
		assert.equal(await content.picture('../../../etc/passwd'), null);
		await assert.rejects(content.save(owner, 'headline', 0, { ...DEFAULTS.headline, picture: '6f1d2a4e-8a4b-4c1e-9d55-0b6a8f1e2c3d' }), refused('picture'), 'a picture nobody uploaded');
		await content.save(owner, 'headline', 0, { ...DEFAULTS.headline, picture: id });
		const loose = await content.addPicture(owner, await picture(200));
		w.clock.now += 2 * DAY;
		await content.tidy();
		assert.ok(await content.picture(id));
		assert.equal(await content.picture(loose.id), null);
		await content.save(owner, 'headline', 1, DEFAULTS.headline);
		w.clock.now += 200 * DAY;
		await content.tidy();
		assert.ok(await content.picture(id), 'an earlier version still needs it');
		w.clock.now += 200 * DAY;
		await content.tidy();
		assert.equal(await content.picture(id), null);
		assert.equal((await content.history(await w.as(OWNER), 'headline')).length, 1, 'what is live stays in the history');
	});

	it('what was read before a change is not kept after it', async () => {
		const owner = await w.as(OWNER);
		const { db } = w.site.core;
		const read = db.all.bind(db);
		let go = () => {};
		const held = new Promise<void>((done) => { go = done; });
		w.clock.now += DAY;
		db.all = (async (...args: Parameters<typeof read>) => { const rows = await read(...args); await held; return rows; }) as typeof db.all;
		const early = content.published();
		await new Promise((done) => setTimeout(done, 20));
		db.all = read;
		await content.save(owner, 'headline', 0, { ...DEFAULTS.headline, title: text('Newer') });
		go();
		await early;
		assert.equal((await content.published()).parts.headline.title.en, 'Newer');
	});

	it('while the database is away, the pages keep their last texts', async () => {
		const owner = await w.as(OWNER);
		await content.save(owner, 'headline', 0, { ...DEFAULTS.headline, title: text('Kept') });
		await content.published();
		w.clock.now += DAY;
		const get = w.site.core.db.all;
		const quiet = console.error;
		console.error = () => {};
		w.site.core.db.all = async () => { throw new Error('gone'); };
		try { assert.equal((await content.published()).parts.headline.title.en, 'Kept'); } finally { w.site.core.db.all = get; console.error = quiet; }
	});
});

test('without a site at all, the texts that come with it are shown', async () => {
	assert.equal(fallback('Europe/Berlin').parts.headline.title.en, 'M4U opens in 2027');
	assert.deepEqual((await published(null, { timeZone: 'Europe/Berlin' } as never)).shown, ['join', 'expect', 'week']);
});

test('what an editor sends is checked field by field', () => {
	const headline = readPart('headline', { title: { en: ' A\nB ', de: 5 }, body: null, picture: '../x', alt: {}, extra: '<script>' });
	assert.deepEqual(headline, { value: { title: { en: 'A B', de: '' }, body: { en: '', de: '' }, picture: '', alt: { en: '', de: '' } }, problems: {} });
	assert.deepEqual(readPart('headline', {}).problems, { title: 'needed' });
	assert.deepEqual(readPart('launch', { at: '2027-02-30T18:00', discord: 'javascript:alert(1)', address: 'x'.repeat(101) }).problems, { at: 'day', discord: 'link', address: 'long' });
	assert.deepEqual(readPart('team', { title: text('T'), items: [{ player: { name: 'a b' }, role: text('') }] }).problems, { 'items.0.player': 'player', 'items.0.role': 'needed' });
	assert.deepEqual(readPart('rules', { items: Array.from({ length: 61 }, () => ({ title: text('x') })) }).problems, { items: 'many' });
	assert.deepEqual(readPart('rules', null).value, { intro: text(''), items: [] });
});
test('the texts that come with the site are valid and leave out what nobody has written yet', () => {
	for (const id of PART_IDS) assert.deepEqual(readPart(id, DEFAULTS[id]), { value: DEFAULTS[id], problems: {} }, id);
	for (const id of ['about', 'team', 'questions', 'rules', 'imprint', 'privacy', 'events', 'pictures'] as const) assert.equal(hasContent(id, DEFAULTS[id] as Part), false, id);
});
test('every part and field has a name in the editor', () => {
	const fields = PART_IDS.flatMap((id) => Object.entries(shapeOf(id)).flatMap(([name, f]) => ('list' in f ? Object.keys(f.list) : [name])));
	for (const key of [...PART_IDS.map((id) => `content.part.${id}`), ...fields.map((f) => `content.field.${f}`)]) assert.ok((keys as string[]).includes(key), key);
});

test('longer texts: headings, lists, links, and nothing else', () => {
	assert.deepEqual(rich('Hello\nthere\n\n## Why\nBecause\n- one\n- [two](https://x.example/a)\n\n<b>no</b> [bad](javascript:alert(1)) [in](/rules)'), [
		{ kind: 'p', pieces: ['Hello\nthere'] }, { kind: 'h', pieces: ['Why'] }, { kind: 'p', pieces: ['Because'] },
		{ kind: 'ul', items: [['one'], [{ text: 'two', href: 'https://x.example/a' }]] },
		{ kind: 'p', pieces: ['<b>no</b> [bad](javascript:alert(1)) ', { text: 'in', href: '/rules' }] }
	]);
	assert.deepEqual(rich('  \n\n '), []);
	for (const href of ['javascript:alert(1)', '//evil.example', 'data:text/html,x', '/\\evil.example', 'ftp://x']) assert.equal(linkable(href), false, href);
	for (const href of ['https://o-net.live', 'mailto:hi@o-net.live', '/rules']) assert.equal(linkable(href), true, href);
});
test('times on a German clock, winter and summer, also in the night the clocks change', () => {
	const at = (local: string) => new Date(momentIn(local, 'Europe/Berlin')).toISOString();
	assert.equal(at('2027-01-15T18:00'), '2027-01-15T17:00:00.000Z');
	assert.equal(at('2027-07-15T18:00'), '2027-07-15T16:00:00.000Z');
	assert.equal(at('2027-03-28T01:30'), '2027-03-28T00:30:00.000Z');
	assert.equal(at('2027-03-28T03:30'), '2027-03-28T01:30:00.000Z');
});
