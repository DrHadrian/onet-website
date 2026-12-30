/** Players' builds in the modpack's main menu: which one shows, saving, both addresses' answers, and deleting for good. */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import type { Part, PartProblems } from '../src/lib/content.ts';
import type { Content } from '../src/lib/server/content/index.ts';
import { addressOf, chosen, MenuPictures } from '../src/lib/server/content/menu.ts';
import { DEFAULTS } from '../src/lib/server/content/defaults.ts';
import { Refused } from '../src/lib/server/core/errors.ts';
import type { Images } from '../src/lib/server/core/images.ts';
import { momentIn } from '../src/lib/zone.ts';
import { BACKENDS, DAY, HELPER, OWNER, PLAYER, refused, ROLE_SUP, world, type World } from './helpers.ts';

const HOUR = 3_600_000;
const text = (en: string, de = en) => ({ en, de });
/** Every number is another picture. */
const screenshot = (n: number, width = 1920, height = 1080) => sharp({ create: { width, height, channels: 3, background: { r: n * 40, g: 90, b: 60 } } }).png().toBuffer();
const entry = (picture: string, name = 'Lunevik', agreed = '2027-01-05') => ({ picture, builder: { name, uuid: null }, agreed });
type Items = Part<'menu'>['items'];

for (const backend of BACKENDS) describe(`menu on ${backend.name}`, () => {
	let w: World;
	let content: Content;
	beforeEach(async () => { w = await world(backend.url); content = w.site.content!; });
	const it = (name: string, run: () => Promise<void>) => test(name, async () => { try { await run(); } finally { await w.close(); } });
	const owner = () => w.as(OWNER);
	const add = async (red: number, width?: number, height?: number) => (await content.addPicture(await owner(), await screenshot(red, width, height))).id;
	const version = async () => (await content.parts(await owner())).menu.version;
	const save = async (items: Items) => content.save(await owner(), 'menu', await version(), { items });
	const items = async () => ((await content.parts(await owner())).menu.value as Part<'menu'>).items;
	const problems = async (run: Promise<unknown>): Promise<PartProblems> => {
		const error = await run.then(() => null, (e: unknown) => e);
		assert.ok(error instanceof Refused && error.code === 'invalid', String(error));
		return error.detail as PartProblems;
	};
	/** Everything the database holds, in all tables of the content and the history of the staff. */
	const everything = async () => {
		const { db, config } = w.site.core;
		const rows = await Promise.all([...['parts', 'history', 'drafts', 'pictures'].map((t) => `content_${t}`), 'core_history', 'core_jobs'].map((t) => db.all(`SELECT * FROM ${config.database.prefix}${t}`)));
		return JSON.stringify(rows);
	};
	const onDisk = (id: string) => existsSync(join(w.folder, 'content', `${id}.webp`));

	it('only whoever may edit content sees the list, changes it or deletes from it', async () => {
		const id = await add(1);
		await save([entry(id)]);
		const player = await w.as(PLAYER);
		for (const run of [() => content.save(player, 'menu', 1, { items: [] }), () => content.parts(player), () => content.menuPictures(player), () => content.deleteForGood(player, id)]) await assert.rejects(run(), refused('forbidden'));
		await w.site.core.accounts.setRoleRights(await owner(), { [ROLE_SUP]: ['content'] });
		const helper = await w.as(HELPER);
		assert.equal((await content.menuPictures(helper)).length, 1);
		assert.deepEqual(await content.deleteForGood(helper, id), []);
	});

	it('what is refused: no day, a day to come, a picture that is too small, the same one twice, too many', async () => {
		const [a, small, wide, tall] = [await add(1), await add(2, 1600, 900), await add(3, 3440, 1440), await add(4, 1080, 1920)];
		assert.deepEqual(await problems(save([entry(a, 'Lunevik', '')])), { 'items.0.agreed': 'needed' });
		assert.deepEqual(await problems(save([entry('')])), { 'items.0.picture': 'needed' });
		assert.deepEqual(await problems(save([entry(a, 'a b')])), { 'items.0.builder': 'player' });
		assert.deepEqual(await problems(save([entry(a, '', '2027-01-11')])), { 'items.0.agreed': 'future' });
		assert.deepEqual(await problems(save([entry(small), entry(a), entry(wide), entry(tall)])), { 'items.0.picture': 'small', 'items.2.picture': 'small', 'items.3.picture': 'small' });
		assert.deepEqual(await problems(save([entry(a), entry(a, 'Kite')])), { 'items.1.picture': 'twice' });
		assert.deepEqual(await problems(save(Array.from({ length: 61 }, () => entry(a)))), { items: 'many' });
		await assert.rejects(save([entry('6f1d2a4e-8a4b-4c1e-9d55-0b6a8f1e2c3d')]), refused('picture'));
		assert.equal(await version(), 0);
		// The clock is at 12:00 in Germany; half an hour before midnight in UTC it is the next day there.
		w.clock.now = Date.UTC(2027, 0, 10, 23, 30);
		await save([entry(a, '', '2027-01-11')]);
		assert.equal(await version(), 1);
	});

	it('a name is only text: nobody is looked up, no account is stored, and none is fine', async () => {
		const [a, b] = [await add(1), await add(2)];
		await save([{ ...entry(a, 'Nobody_here'), builder: { name: 'Nobody_here', uuid: '99999999-2222-4333-8444-555555555555' } }, entry(b, '')]);
		assert.deepEqual((await items()).map((i) => i.builder), [{ name: 'Nobody_here', uuid: null }, { name: '', uuid: null }]);
	});

	it('the same file is the same picture, wherever and whenever it is uploaded', async () => {
		const a = await add(1);
		assert.equal(await add(1), a);
		assert.notEqual(await add(2), a);
		assert.equal(readdirSync(join(w.folder, 'content')).length, 2);
		w.clock.now += 3 * DAY;
		assert.equal(await add(1), a);
		await content.tidy();
		assert.ok(onDisk(a), 'uploaded again a moment ago, so it is not left over');
	});

	it('both answers: nothing without entries; then one picture, the same until the hour is over', async () => {
		assert.equal(await content.menuNow(), null);
		assert.equal(await content.menuJpeg(addressOf('x')), null);
		const ids = [await add(1), await add(2), await add(3)];
		await save([entry(ids[0], '_Steve_'), entry(ids[1], ''), entry(ids[2], 'Kite')]);
		const seen = new Set<string>();
		for (let hour = 0; hour < 6; hour++) {
			const now = (await content.menuNow())!;
			const from = (await items()).find((i) => addressOf(i.picture) === now.id)!;
			assert.equal(now.builder, from.builder.name);
			assert.notEqual(now.id, from.picture);
			assert.equal(await content.picture(now.id), null, 'the address doesn’t open the original');
			w.clock.now += HOUR - 1;
			assert.deepEqual(await content.menuNow(), now);
			w.clock.now += 1;
			seen.add(now.id);
		}
		assert.equal(seen.size, 3);
		const jpeg = (await content.menuJpeg(addressOf(ids[0])))!;
		const { format, width, height } = await sharp(jpeg).metadata();
		assert.deepEqual([format, width, height], ['jpeg', 1920, 1080]);
	});

	it('an address keeps its picture in later hours and with another name, and is gone with the entry', async () => {
		const [a, b] = [await add(1), await add(2)];
		await save([entry(a), entry(b)]);
		const before = (await content.menuJpeg(addressOf(a)))!;
		w.clock.now += 5 * HOUR;
		await save([entry(a, 'Someone_else'), entry(b)]);
		assert.ok(before.equals((await content.menuJpeg(addressOf(a)))!));
		await save([entry(b)]);
		assert.equal(await content.menuJpeg(addressOf(a)), null);
		assert.equal(content.kept(), 0, 'nor is it kept in memory');
		assert.equal((await content.menuNow())!.id, addressOf(b));
		await save([]);
		assert.equal(await content.menuNow(), null);
	});

	it('no answer when the file is missing', async () => {
		const id = await add(1);
		await save([entry(id)]);
		await rm(join(w.folder, 'content', `${id}.webp`));
		assert.equal(await content.menuNow(), null);
		assert.equal(await content.menuJpeg(addressOf(id)), null);
	});

	it('while the database is away, the menu goes on with what was read last', async () => {
		await save([entry(await add(1))]);
		const now = await content.menuNow();
		const { db } = w.site.core;
		const [read, quiet] = [db.all, console.error];
		console.error = () => {};
		db.all = async () => { throw new Error('gone'); };
		w.clock.now += 60_000;
		try { assert.deepEqual(await content.menuNow(), now); } finally { db.all = read; console.error = quiet; }
	});

	it('the menu has no preview, so nothing of it is ever kept as a draft', async () => {
		const id = await add(1);
		await assert.rejects(content.draft(await owner(), 'menu', { items: [entry(id, 'Kite')] }), refused('invalid'));
		assert.ok(!(await everything()).includes('Kite'));
	});

	// ------------------------------------------------------------ deleting for good

	it('delete for good: list, every earlier version, both addresses, memory and disk', async () => {
		const [a, b] = [await add(1), await add(2)];
		await save([entry(a, 'Zz_first'), entry(b, 'Kite')]);
		await save([entry(b, 'Kite'), entry(a, 'Zz_second')]);
		await save([entry(a, 'Zz_third'), entry(b, 'Kite')]);
		await content.menuJpeg(addressOf(a));
		assert.equal(content.kept(), 1);
		assert.deepEqual(await content.deleteForGood(await owner(), a), []);
		assert.equal(content.kept(), 0);
		assert.ok(!onDisk(a) && onDisk(b));
		assert.equal(await content.menuJpeg(addressOf(a)), null);
		assert.equal((await content.menuNow())!.builder, 'Kite');
		const rows = await everything();
		assert.ok(!/Zz_/.test(rows) && !rows.includes(a), 'neither name nor picture is anywhere in the database');
		assert.deepEqual((await items()).map((i) => i.builder.name), ['Kite']);
		const history = await content.history(await owner(), 'menu');
		assert.equal(history.length, 3);
		for (const { id } of history) {
			await content.bringBack(await owner(), 'menu', id);
			assert.deepEqual((await items()).map((i) => i.picture), [b]);
		}
		const [said] = (await w.site.core.history(await owner())).filter((h) => h.action === 'content.deleted');
		assert.deepEqual([said.target, said.detail], ['menu', '']);
		await assert.rejects(content.deleteForGood(await owner(), a), refused('not-found'));
	});

	it('delete for good also finds a picture that is only left in earlier versions', async () => {
		const [a, b] = [await add(1), await add(2)];
		await save([entry(a, 'Zz_old', '2027-01-02'), entry(b, '')]);
		await save([entry(a, 'Zz_new', '2027-01-03'), entry(b, '')]);
		await save([entry(b, '')]);
		assert.deepEqual(await content.menuPictures(await owner()), [
			{ picture: a, names: ['Zz_new', 'Zz_old'], agreed: '2027-01-03', now: false, also: [] },
			{ picture: b, names: [''], agreed: '2027-01-05', now: true, also: [] }
		]);
		const before = await version();
		await content.deleteForGood(await owner(), a);
		assert.equal(await version(), before + 1);
		assert.ok(!/Zz_/.test(await everything()) && !onDisk(a));
		assert.deepEqual((await content.menuPictures(await owner())).map((p) => p.picture), [b]);
	});

	it('an editor that was open meanwhile can’t save the entry back', async () => {
		const [a, b] = [await add(1), await add(2)];
		await save([entry(a), entry(b)]);
		const open = await version();
		await content.deleteForGood(await owner(), a);
		await assert.rejects(content.save(await owner(), 'menu', open, { items: [entry(b)] }), refused('conflict'));
		await assert.rejects(content.save(await owner(), 'menu', open, { items: [entry(a), entry(b)] }), refused('conflict'));
		await assert.rejects(save([entry(a), entry(b)]), refused('picture'), 'nor with the newest version');
	});

	it('bringing back a version while it is being deleted from never returns the entry', async () => {
		const [a, b] = [await add(1), await add(2)];
		await save([entry(a, 'Zz_gone'), entry(b)]);
		await save([entry(b)]);
		const [, old] = await content.history(await owner(), 'menu');
		const user = await owner();
		await Promise.all([content.deleteForGood(user, a), content.bringBack(user, 'menu', old.id)]);
		assert.ok(!(await everything()).includes('Zz_gone'));
	});

	it('a picture another part shows now stays there, and staff hear where', async () => {
		const a = await add(1);
		await content.save(await owner(), 'headline', 0, { ...DEFAULTS.headline, picture: a });
		await save([entry(a, 'Zz_gone')]);
		assert.deepEqual((await content.menuPictures(await owner()))[0].also, ['headline']);
		assert.deepEqual(await content.deleteForGood(await owner(), a), ['headline']);
		assert.ok(onDisk(a));
		assert.equal((await content.published()).parts.headline.picture, a);
		assert.equal(await content.menuJpeg(addressOf(a)), null);
		assert.ok(!(await everything()).includes('Zz_gone'));
	});

	it('a picture other parts only have in earlier versions or in a preview goes, and doesn’t come back with them', async () => {
		const [a, b] = [await add(1), await add(2)];
		const user = await owner();
		const pictures = { title: text('Pictures'), items: [{ picture: a, alt: text('One') }, { picture: b, alt: text('Two') }] };
		await content.save(user, 'headline', 0, { ...DEFAULTS.headline, picture: a });
		await content.save(user, 'headline', 1, DEFAULTS.headline);
		await content.save(user, 'pictures', 0, pictures);
		await content.save(user, 'pictures', 1, { title: text('Pictures'), items: [] });
		await content.draft(user, 'pictures', pictures);
		await save([entry(a)]);
		assert.deepEqual(await content.deleteForGood(user, a), []);
		assert.ok(!onDisk(a) && onDisk(b));
		await content.bringBack(user, 'headline', (await content.history(user, 'headline'))[1].id);
		await content.bringBack(user, 'pictures', (await content.history(user, 'pictures'))[1].id);
		const { parts } = await content.published();
		assert.equal(parts.headline.picture, '');
		assert.deepEqual(parts.pictures.items.map((i) => i.picture), [b]);
	});

	// ------------------------------------------------------------ what happens in between

	/** Runs `meanwhile` right before the file of a deleted picture goes, and gives it time to get in the way. */
	const beforeRemoving = (meanwhile: () => Promise<unknown>) => {
		const { images } = content as unknown as { images: Images };
		const remove = images.remove.bind(images);
		let other: Promise<unknown> | undefined;
		images.remove = async (id) => { other ??= meanwhile().then(() => 'done', (error: unknown) => error); await new Promise((r) => setTimeout(r, 200)); await remove(id); };
		return async () => { images.remove = remove; return other; };
	};
	/** The database and the disk agree about a picture. */
	const whole = async (id: string) => assert.equal((await content.published()).sizes[id] !== undefined, onDisk(id), 'known, but without a file, or the other way round');

	it('delete for good that stops before the file is gone is finished by the hourly tidying', async () => {
		const a = await add(1);
		const user = await owner();
		await content.save(user, 'headline', 0, { ...DEFAULTS.headline, picture: a });
		await content.save(user, 'headline', 1, DEFAULTS.headline);
		await save([entry(a, 'Zz_gone')]);
		const { images } = content as unknown as { images: Images };
		const remove = images.remove.bind(images);
		images.remove = async () => { throw new Error('stopped'); };
		await assert.rejects(content.deleteForGood(user, a), /stopped/);
		images.remove = remove;
		assert.ok(onDisk(a) && !(await everything()).includes('Zz_gone'));
		await content.bringBack(user, 'headline', (await content.history(user, 'headline'))[1].id);
		assert.equal((await content.published()).parts.headline.picture, '', 'it counts as deleted from the start');
		await content.tidy();
		assert.ok(!onDisk(a), 'an earlier version of the headline must not keep it');
	});

	it('the same file uploaded while it is being deleted or tidied away is there afterwards', async () => {
		const a = await add(1);
		await save([entry(a)]);
		let done = beforeRemoving(() => add(1));
		await content.deleteForGood(await owner(), a);
		assert.equal(await done(), 'done');
		await whole(a);
		w.clock.now += 2 * DAY;
		const loose = await add(2);
		w.clock.now += 2 * DAY;
		done = beforeRemoving(() => add(2));
		await content.tidy();
		await done();
		await whole(loose);
	});

	it('no other part gets a picture that is being deleted, neither saved nor brought back', async () => {
		const a = await add(1);
		const user = await owner();
		await save([entry(a)]);
		const done = beforeRemoving(() => content.save(user, 'headline', 0, { ...DEFAULTS.headline, picture: a }));
		await content.deleteForGood(user, a);
		assert.ok(refused('picture')(await done()));
		assert.equal((await content.published()).parts.headline.picture, '');
	});

	it('a file that was only half written doesn’t stay broken when it is uploaded again', async () => {
		const a = await add(1);
		const path = join(w.folder, 'content', `${a}.webp`);
		const good = readFileSync(path);
		writeFileSync(path, good.subarray(0, 20));
		assert.equal(await add(1), a);
		assert.ok(good.equals(readFileSync(path)));
		assert.deepEqual(readdirSync(join(w.folder, 'content')), [`${a}.webp`]);
	});
});

// ---------------------------------------------------------------- which picture

const list = (n: number) => Array.from({ length: n }, (_, i) => ({ picture: `picture-${i}` }));
test('which picture: nothing from an empty list, the same for a whole hour, and every one once per round', () => {
	assert.equal(chosen([], 0), null);
	for (const n of [1, 2, 3, 7, 24, 60]) {
		const entries = list(n);
		const first = Math.ceil(Date.UTC(2027, 0, 1) / HOUR / n) * n;
		for (let round = 0; round < 5; round++) {
			const hours = Array.from({ length: n }, (_, i) => (first + round * n + i) * HOUR);
			assert.equal(new Set(hours.map((at) => chosen(entries, at)!.picture)).size, n, `${n} entries, round ${round}`);
			for (const at of hours) assert.equal(chosen(entries, at), chosen(entries, at + HOUR - 1));
		}
	}
});
test('which picture: whoever always plays at 18:00 sees all of them within a year', () => {
	for (const n of [2, 6, 8, 12, 24]) {
		const seen = new Set<string>();
		for (let day = 0; day < 365; day++) seen.add(chosen(list(n), momentIn(`${new Date(Date.UTC(2027, 0, 1 + day)).toISOString().slice(0, 10)}T18:00`, 'Europe/Berlin'))!.picture);
		assert.equal(seen.size, n);
	}
});
test('which picture: a longer or shorter list still gives an answer from it', () => {
	const now = Date.UTC(2027, 5, 1, 12);
	for (let n = 1; n <= 60; n++) assert.ok(list(n).some((e) => e.picture === chosen(list(n), now)!.picture));
});

test('many at once: the JPEG is made once, and one that couldn’t be made is tried again', async () => {
	let reads = 0;
	let there = false;
	const original = await sharp(await screenshot(1, 2048, 1280)).webp().toBuffer();
	const pictures = new MenuPictures(async () => { reads++; await new Promise((r) => setTimeout(r, 5)); return there ? original : null; });
	assert.equal(await pictures.get('a'), null);
	there = true;
	const all = await Promise.all(Array.from({ length: 50 }, () => pictures.get('a')));
	assert.equal(reads, 2);
	assert.ok(all.every((jpeg) => jpeg === all[0] && jpeg !== null));
	pictures.keep([]);
	await pictures.get('a');
	assert.equal(reads, 3);
});
