/** Applying: forms, drafts, pictures, sending, one's own applications, and what is deleted when. */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { Refused } from '../src/lib/server/core/errors.ts';
import { ANSWERS, applyWorld, picture, type ApplyWorld } from './applying.ts';
import { BACKENDS, DAY, MINUTE, NEWBIE, OWNER, PLAYER, refused, world } from './helpers.ts';

async function quietly(run: () => Promise<void>): Promise<void> {
	const before = console.error;
	console.error = () => {};
	try { await run(); } finally { console.error = before; }
}

for (const backend of BACKENDS) describe(`applying on ${backend.name}`, () => {
	let w: ApplyWorld;
	beforeEach(async () => { w = await applyWorld(backend.url); });
	const it = (name: string, run: () => Promise<void>) => test(name, async () => { try { await run(); } finally { await w.close(); } });
	const flags = async (id: string) => (JSON.parse((await w.site.core.db.get<{ flags: string }>(`SELECT flags FROM ${w.apply.t.applications} WHERE id = ?`, [id]))!.flags) as { en: string }[]).map((f) => f.en);

	it('starts with a closed form that nobody can send', async () => {
		const form = (await w.apply.forms.all())[0];
		assert.equal(form.open, false);
		assert.deepEqual(await w.apply.sending.standing(PLAYER, form), { state: 'closed' });
		await assert.rejects(w.send(PLAYER, 'Lunevik'), refused('closed'));
	});

	it('sending stores the answers with the real spelling of the name, and clears the draft', async () => {
		const form = await w.form();
		await w.send(PLAYER, 'lunevik');
		const [own] = await w.apply.sending.mine(PLAYER);
		assert.equal(own.status, 'waiting');
		assert.equal(own.answers.find((a) => a.id === 'minecraft')?.text, 'Lunevik');
		assert.equal(own.answers.find((a) => a.id === 'before')?.choices?.[0].de, 'Nein');
		assert.deepEqual(await w.apply.sending.draft(PLAYER, form.id), {});
		await assert.rejects(w.send(PLAYER, 'Lunevik'), refused('active'));
		assert.deepEqual(await w.apply.sending.mine(NEWBIE), []);
	});

	it('only people on our Discord can send; the answers stay saved', async () => {
		const form = await w.form();
		const draft = { minecraft: 'Lunevik', ...ANSWERS };
		w.fake.users.get(PLAYER)!.roles = null;
		await assert.rejects(w.send(PLAYER, 'Lunevik'), refused('not-member'));
		assert.deepEqual(await w.apply.sending.draft(PLAYER, form.id), draft);
		w.fake.discordDown = true;
		await quietly(() => assert.rejects(w.send(PLAYER, 'Lunevik'), refused('unreachable')));
		assert.deepEqual(await w.apply.sending.draft(PLAYER, form.id), draft);
		assert.equal((await w.apply.sending.mine(PLAYER)).length, 0);
		w.fake.discordDown = false;
		w.fake.users.get(PLAYER)!.roles = [];
		await w.send(PLAYER, 'Lunevik');
	});

	it('sending twice at once makes one application', async () => {
		const form = await w.form();
		const user = await w.as(PLAYER);
		await w.apply.sending.saveDraft(PLAYER, form, { minecraft: 'Lunevik', ...ANSWERS });
		const results = await Promise.allSettled([w.apply.sending.send(user, form), w.apply.sending.send(user, form)]);
		assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
		assert.equal((await w.apply.sending.mine(PLAYER)).length, 1);
	});

	it('a draft keeps only answers to this form’s questions', async () => {
		const form = await w.form();
		await w.apply.sending.saveDraft(PLAYER, form, { age: 17, made: 'up' });
		await w.apply.sending.saveDraft(PLAYER, form, { minecraft: 'Lunevik' });
		assert.deepEqual(await w.apply.sending.draft(PLAYER, form.id), { age: 17, minecraft: 'Lunevik' });
	});

	it('rules flag and stop, and the Minecraft name is checked', async () => {
		await w.form((f) => { f.rules.push({ id: 'age', when: { field: 'age', op: 'below', value: '14' }, action: 'stop', text: { en: 'You must be 14', de: 'Du musst 14 sein' } }); });
		await assert.rejects(w.send(NEWBIE, 'kitebox', { age: 13 }), refused('stopped'));
		await assert.rejects(w.send(NEWBIE, 'kitebox', { plans: 'short' }), refused('invalid'));
		await assert.rejects(w.send(NEWBIE, 'NobodyHere'), (e) => { refused('invalid')(e); assert.deepEqual((e as Refused).detail, { minecraft: { key: 'bad-name' } }); return true; });
		assert.deepEqual(await flags(await w.send(NEWBIE, 'kitebox', { banned: 'yes', why: 'A misunderstanding' })), ['Discord account is less than 30 days old', 'Was banned on another server']);
		assert.deepEqual(await flags(await w.send(PLAYER, 'kitebox')), ['Another Discord account applied with this Minecraft account']);
	});

	it('if Mojang is down the application still goes through and the name is checked later', async () => {
		await w.form();
		w.fake.mojangDown = true;
		const [good, bad] = [await w.send(PLAYER, 'lunevik'), await w.send(NEWBIE, 'NobodyHere', {})];
		assert.match((await flags(good))[0], /Mojang didn’t answer/);
		w.clock.now += 5 * MINUTE;
		await w.site.core.jobs.work();
		assert.match((await flags(good))[0], /Mojang didn’t answer/, 'still down');
		w.fake.mojangDown = false;
		w.clock.now += 10 * MINUTE;
		await w.site.core.jobs.work();
		assert.deepEqual(await flags(good), []);
		assert.ok((await flags(bad)).includes('There is no Minecraft account with this name'));
		assert.equal((await w.site.core.db.get(`SELECT mc_name FROM ${w.apply.t.applications} WHERE id = ?`, [good]))!.mc_name, 'Lunevik');
	});

	it('editing a form: old applications stay as they were, two editors never overwrite each other', async () => {
		const form = await w.form();
		await w.send(PLAYER, 'Lunevik');
		const [owner, player] = [await w.as(OWNER), await w.as(PLAYER)];
		const changed = structuredClone(form.definition);
		changed.pages[1].fields[0].label.en = 'A new question';
		await w.apply.forms.save(owner, form.id, form.version, 'smp', changed);
		assert.equal((await w.apply.sending.mine(PLAYER))[0].answers.find((a) => a.id === 'plans')?.label.en, 'What do you want to do on M4U?');
		await assert.rejects(w.apply.forms.save(owner, form.id, form.version, 'smp', changed), refused('conflict'));
		await assert.rejects(w.apply.forms.save(owner, form.id, form.version + 1, 'smp', {}), refused('invalid'));
		await assert.rejects(w.apply.forms.delete(owner, form.id), refused('conflict'));
		const extra = await w.apply.forms.create(owner, 'builder');
		await assert.rejects(w.apply.forms.create(owner, 'builder'), refused('slug'));
		await assert.rejects(w.apply.forms.create(owner, 'Not OK/'), refused('slug'));
		await assert.rejects(w.apply.forms.save(owner, extra.id, 1, 'smp', extra.definition), refused('slug'));
		await w.apply.forms.delete(owner, extra.id);
		assert.equal((await w.apply.forms.all()).length, 1);
		for (const work of [w.apply.forms.create(player, 'mine'), w.apply.forms.save(player, form.id, 3, 'smp', changed), w.apply.forms.open(player, form.id, false), w.apply.forms.delete(player, form.id)]) await assert.rejects(work, refused('forbidden'));
	});

	it('pictures are written again without hidden data, and only their owner sees them before sending', async () => {
		const form = await w.form();
		const { sending, pictures } = w.apply;
		const input = await picture();
		assert.ok(input.includes('secret-place'));
		const image = await sending.addPicture(PLAYER, form, 'builds', input);
		for (const bad of ['<svg onload="x"/>', '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>']) await assert.rejects(sending.addPicture(PLAYER, form, 'builds', Buffer.from(bad)), refused('picture'));
		await assert.rejects(sending.addPicture(PLAYER, form, 'plans', input), refused('not-found'));
		const [owner, player, other] = [await w.as(OWNER), await w.as(PLAYER), await w.as(NEWBIE)];
		const stored = await pictures.read(player, image);
		assert.ok(!stored.includes('secret-place'));
		assert.equal((await sharp(stored).metadata()).format, 'webp');
		await assert.rejects(pictures.read(owner, image), refused('not-found'), 'staff see nothing before it is sent');
		for (const id of [image, crypto.randomUUID(), '../../test.db']) await assert.rejects(pictures.read(other, id), refused('not-found'));
		await assert.rejects(w.send(NEWBIE, 'kitebox', { builds: [image] }), refused('invalid'), 'someone else’s picture');
		await pictures.remove(NEWBIE, image);
		await w.send(PLAYER, 'Lunevik', { builds: [image] });
		await pictures.read(owner, image);
		await assert.rejects(pictures.read(other, image), refused('not-found'));
		await pictures.remove(PLAYER, image);
		await pictures.read(owner, image);
		await assert.rejects(sending.addPicture(PLAYER, form, 'builds', input), refused('closed'), 'nothing to add it to any more');
	});

	it('nobody fills the disk with pictures they never send', async () => {
		const form = await w.form();
		const input = await picture();
		for (let i = 0; i < 24; i++) await w.apply.sending.addPicture(PLAYER, form, 'builds', input);
		await assert.rejects(w.apply.sending.addPicture(PLAYER, form, 'builds', input), refused('too-many'));
	});

	it('a player can take an application back, apply again, and delete everything', async () => {
		const form = await w.form();
		const player = await w.as(PLAYER);
		const id = await w.send(PLAYER, 'Lunevik');
		await assert.rejects(w.apply.sending.withdraw(await w.as(NEWBIE), id), refused('not-found'));
		await w.apply.sending.withdraw(player, id);
		await assert.rejects(w.apply.sending.withdraw(player, id), refused('decided'));
		const image = await w.apply.sending.addPicture(PLAYER, form, 'builds', await picture());
		await w.send(PLAYER, 'Lunevik', { builds: [image] });
		const loose = await w.apply.sending.addPicture(PLAYER, await otherForm(), 'pics', await picture());
		await w.apply.sending.saveDraft(PLAYER, await w.apply.forms.get('slug', 'art'), { pics: [loose] });
		const out = (await w.site.core.accounts.exportOf(player)).applications as { sent: unknown[]; unfinished: { form: string }[] };
		assert.equal(out.sent.length, 2);
		assert.equal(out.unfinished[0].form, 'art');
		await w.site.core.accounts.remove(player);
		for (const table of Object.values(w.apply.t)) assert.ok(!JSON.stringify(await w.site.core.db.all(`SELECT * FROM ${table}`)).includes(PLAYER), table);
		assert.deepEqual(readdirSync(join(w.folder, 'applications')), []);
	});
	async function otherForm() {
		const owner = await w.as(OWNER);
		const form = await w.apply.forms.create(owner, 'art');
		form.definition.pages[0].fields = [{ ...form.definition.pages[0].fields[0], id: 'pics', type: 'images', max: 2 }];
		await w.apply.forms.save(owner, form.id, 1, 'art', form.definition);
		await w.apply.forms.open(owner, form.id, true);
		return w.apply.forms.get('id', form.id);
	}

	it('what was taken back goes after 7 days, half-written forms after 30; people with an application stay', async () => {
		const form = await w.form();
		const image = await w.apply.sending.addPicture(NEWBIE, form, 'builds', await picture());
		await w.as(NEWBIE);
		await w.apply.sending.saveDraft(NEWBIE, form, { builds: [image] });
		const id = await w.send(PLAYER, 'Lunevik');
		await w.apply.sending.withdraw(await w.as(PLAYER), id);
		w.clock.now += 7 * DAY - 1;
		await w.site.core.tidy();
		assert.equal((await w.apply.sending.mine(PLAYER)).length, 1);
		w.clock.now += 1;
		await w.site.core.tidy();
		assert.equal((await w.apply.sending.mine(PLAYER)).length, 0);
		assert.ok(existsSync(join(w.folder, 'applications', `${image}.webp`)));
		await w.send(PLAYER, 'Lunevik');
		w.clock.now += 60 * DAY;
		await w.site.core.tidy();
		assert.deepEqual(await w.apply.sending.draft(NEWBIE, form.id), {});
		assert.ok(!existsSync(join(w.folder, 'applications', `${image}.webp`)));
		const people = (await w.site.core.db.all<{ id: string }>(`SELECT id FROM ${w.site.core.t.users}`)).map((u) => u.id);
		assert.ok(people.includes(PLAYER) && !people.includes(NEWBIE));
	});
});

test('without a bot nobody can be checked, so nothing is sent', async () => {
	const w = await applyWorld(BACKENDS[0].url, { DISCORD_BOT_TOKEN: '' });
	try {
		await w.form();
		await assert.rejects(w.send(PLAYER, 'Lunevik'), refused('unreachable'));
	} finally { await w.close(); }
});

test('an area that can’t start is off; nobody is deleted or forgotten halfway meanwhile', () => quietly(async () => {
	const w = await world(BACKENDS[0].url, { APP_URL: 'o-net.live/app' });
	try {
		assert.equal(w.site.applications, null);
		assert.match(w.site.broken.applications, /APP_URL must start with https/);
		const player = await w.as(PLAYER);
		await assert.rejects(w.site.core.accounts.remove(player), refused('incomplete'));
		await assert.rejects(w.site.core.accounts.exportOf(player), refused('incomplete'));
		w.clock.now += 90 * DAY;
		await w.site.core.tidy();
		assert.equal((await w.site.core.db.all(`SELECT id FROM ${w.site.core.t.users}`)).length, 1);
	} finally { await w.close(); }
}));
