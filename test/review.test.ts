/** Staff: deciding, results, notes, the staff app and its notifications, and how long everything is kept. */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { UNDO } from '../src/lib/server/applications/index.ts';
import type { User } from '../src/lib/server/core/accounts.ts';
import { applyWorld, picture, type ApplyWorld } from './applying.ts';
import { BACKENDS, DAY, HELPER, MINUTE, MOD, NEWBIE, OWNER, PLAYER, refused, ROLE_MOD, ROLE_PLAYER, ROLE_SUP } from './helpers.ts';

for (const backend of BACKENDS) describe(`review on ${backend.name}`, () => {
	let w: ApplyWorld;
	beforeEach(async () => { w = await applyWorld(backend.url); });
	const it = (name: string, run: () => Promise<void>) => test(name, async () => { try { await run(); } finally { await w.close(); } });
	const roles = async (map: Record<string, string[]> = { [ROLE_MOD]: ['decide'], [ROLE_SUP]: ['view'] }) => w.site.core.accounts.setRoleRights(await w.as(OWNER), map);

	it('an application goes from sending to accepted, with message, role and whitelist', async () => {
		await w.form((f) => { f.roleId = ROLE_PLAYER; });
		const id = await w.send(PLAYER, 'lunevik');
		const owner = await w.as(OWNER);
		assert.deepEqual((await w.apply.review.stack(owner, null)).ids, [id]);
		const detail = await w.apply.review.detail(owner, id);
		assert.equal(detail.name, 'Lunevik', 'the real spelling from Mojang');
		assert.deepEqual(detail.flags, []);
		assert.equal(detail.answers.find((a) => a.id === 'before')?.choices?.[0].de, 'Nein');
		const result = await w.apply.review.vote(owner, id, 'accept');
		assert.deepEqual(result, { status: 'accepted', undoUntil: w.clock.now + UNDO });
		assert.equal((await w.apply.sending.mine(PLAYER))[0].status, 'waiting', 'the player sees nothing while it can be undone');
		assert.deepEqual(await w.apply.whitelist.accepted(), []);
		await w.work();
		assert.equal(w.fake.messages.length, 0);
		w.clock.now += UNDO;
		await w.work();
		assert.equal((await w.apply.sending.mine(PLAYER))[0].status, 'accepted');
		assert.match(w.fake.messages[0].content, /accepted[\s\S]*https:\/\/o-net\.example\/me/);
		assert.equal(w.fake.messages[0].to, PLAYER);
		assert.deepEqual(w.fake.users.get(PLAYER)?.roles, [ROLE_PLAYER]);
		assert.equal((await w.apply.whitelist.accepted())[0].name, 'Lunevik');
		await w.work();
		assert.equal(w.fake.messages.length, 1, 'told only once');
		await assert.rejects(w.send(PLAYER, 'Lunevik'), refused('active'));
	});

	it('undo within ten seconds takes everything back', async () => {
		await w.form((f) => { f.roleId = ROLE_PLAYER; });
		const id = await w.send(PLAYER, 'Lunevik');
		const owner = await w.as(OWNER);
		await w.apply.review.vote(owner, id, 'accept');
		w.clock.now += UNDO - 1;
		await w.apply.review.undo(owner, id);
		w.clock.now += DAY;
		await w.work();
		assert.equal(w.fake.messages.length, 0);
		assert.deepEqual(w.fake.users.get(PLAYER)?.roles, []);
		assert.deepEqual((await w.apply.review.stack(owner, null)).ids, [id]);
		await w.apply.review.vote(owner, id, 'reject');
		w.clock.now += UNDO;
		await assert.rejects(w.apply.review.undo(owner, id), refused('too-late'));
	});

	it('several votes: hidden until you voted, and the last one needed decides', async () => {
		await roles();
		await w.form((f) => { f.votes = { accept: 2, reject: 2 }; });
		const id = await w.send(PLAYER, 'Lunevik');
		const [owner, mod] = [await w.as(OWNER), await w.as(MOD)];
		assert.equal((await w.apply.review.vote(owner, id, 'reject', { reason: 'little', note: 'one line only', message: 'Tell us more.' })).status, 'waiting');
		assert.equal((await w.apply.review.detail(mod, id)).votes.list, null);
		assert.equal((await w.apply.review.detail(mod, id)).votes.given, 1);
		assert.equal((await w.apply.review.stack(owner, null)).total, 0, 'not in my stack after I voted');
		assert.equal((await w.apply.review.stack(mod, null)).total, 1);
		await assert.rejects(w.apply.review.vote(owner, id, 'accept'), refused('decided'));
		assert.equal((await w.apply.review.vote(mod, id, 'reject')).status, 'rejected');
		const detail = await w.apply.review.detail(mod, id);
		assert.equal(detail.votes.list?.find((v) => v.name === 'Adrian')?.note, 'one line only');
		assert.equal(detail.decision?.message, 'Tell us more.', 'the reason given with the first vote is kept');
		await assert.rejects(w.apply.review.undo(owner, id), refused('too-late'), 'only the deciding vote can be undone after the decision');
		await w.apply.review.undo(mod, id);
		assert.equal((await w.apply.review.detail(owner, id)).status, 'waiting');
		assert.equal((await w.apply.review.detail(owner, id)).votes.given, 1);
	});

	it('two staff members deciding at the same moment give one decision', async () => {
		await roles();
		await w.form();
		const id = await w.send(PLAYER, 'Lunevik');
		const results = await Promise.allSettled([w.apply.review.vote(await w.as(OWNER), id, 'accept'), w.apply.review.vote(await w.as(MOD), id, 'reject')]);
		assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
		refused('decided')((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason);
	});

	it('rejecting: reason, message, waiting time, then applying again', async () => {
		await w.form();
		const id = await w.send(PLAYER, 'Lunevik');
		const owner = await w.as(OWNER);
		await assert.rejects(w.apply.review.vote(owner, id, 'reject', { reason: 'made-up' }), refused('invalid'));
		await w.apply.review.vote(owner, id, 'reject', { reason: 'little', message: 'Tell us more.', note: 'staff only' });
		w.clock.now += UNDO;
		await w.work();
		assert.match(w.fake.messages[0].content, /Reason: Too little information\nTell us more\.\nYou can apply again from 24 January 2027/);
		assert.ok(!w.fake.messages[0].content.includes('staff only'));
		assert.ok(!JSON.stringify(await w.apply.sending.mine(PLAYER)).includes('staff only'));
		await assert.rejects(w.send(PLAYER, 'Lunevik'), refused('wait'));
		w.clock.now += 14 * DAY;
		const second = await w.send(PLAYER, 'Lunevik');
		assert.equal((await w.apply.review.detail(owner, second)).attempt, 2);
		assert.equal((await w.apply.review.detail(owner, second)).earlier[0].id, id);
		await assert.rejects(w.apply.review.reopen(owner, id), refused('newer'));
	});

	it('staff can let someone apply again early, and block someone', async () => {
		await w.form();
		const id = await w.send(PLAYER, 'Lunevik');
		const owner = await w.as(OWNER);
		await w.apply.review.vote(owner, id, 'reject');
		w.clock.now += UNDO + 1;
		await w.apply.review.allowAgain(owner, id);
		w.clock.now += 1;
		assert.equal((await w.apply.sending.standing(PLAYER, (await w.apply.forms.all())[0])).state, 'ok');
		await w.apply.blocks.block(owner, id);
		await assert.rejects(w.send(PLAYER, 'Lunevik'), refused('blocked'));
		await w.site.core.accounts.remove(await w.as(PLAYER));
		await assert.rejects(w.send(PLAYER, 'Lunevik'), refused('blocked'), 'deleting your data does not lift a block');
	});

	it('reopening an accepted application takes role and whitelist away again', async () => {
		await w.form((f) => { f.roleId = ROLE_PLAYER; });
		const id = await w.send(PLAYER, 'Lunevik');
		const owner = await w.as(OWNER);
		await w.apply.review.vote(owner, id, 'accept');
		w.clock.now += UNDO;
		await w.work();
		await w.apply.review.reopen(owner, id);
		await w.work();
		assert.deepEqual(w.fake.users.get(PLAYER)?.roles, []);
		assert.deepEqual(await w.apply.whitelist.accepted(), []);
		assert.equal((await w.apply.review.detail(owner, id)).votes.given, 0);
	});

	it('if Mojang is down the application still goes through and the name is checked later', async () => {
		await w.form();
		w.fake.mojangDown = true;
		const id = await w.send(PLAYER, 'lunevik');
		const owner = await w.as(OWNER);
		assert.match((await w.apply.review.detail(owner, id)).flags[0].en, /Mojang/);
		await w.apply.review.vote(owner, id, 'accept');
		w.clock.now += 5 * MINUTE;
		await w.work();
		assert.deepEqual(await w.apply.whitelist.accepted(), [], 'never whitelisted without a checked account');
		w.fake.mojangDown = false;
		w.clock.now += 10 * MINUTE;
		await w.work();
		assert.equal((await w.apply.whitelist.accepted()).length, 1);
		assert.deepEqual((await w.apply.review.detail(owner, id)).flags, []);
	});

	it('Discord down: the message is sent later; blocked messages are reported to staff', async () => {
		await w.form();
		const owner = await w.as(OWNER);
		const id = await w.send(PLAYER, 'Lunevik');
		await w.apply.review.vote(owner, id, 'accept');
		w.clock.now += UNDO;
		w.fake.discordDown = true;
		await w.work();
		assert.equal((await w.apply.review.detail(owner, id)).failed.length, 0);
		w.fake.discordDown = false;
		w.clock.now += 3 * MINUTE;
		await w.work();
		assert.equal(w.fake.messages.length, 1);
		w.fake.users.get(NEWBIE)!.blocksMessages = true;
		const second = await w.send(NEWBIE, 'kitebox');
		await w.apply.review.vote(owner, second, 'reject');
		w.clock.now += UNDO;
		await w.work();
		assert.deepEqual((await w.apply.review.detail(owner, second)).failed, [{ kind: 'dm', error: 'blocked' }]);
	});

	it('nobody decides on their own application', async () => {
		await roles();
		await w.form();
		const id = await w.send(MOD, 'mossbeard');
		const mod = await w.as(MOD);
		assert.equal((await w.apply.review.stack(mod, null)).total, 0);
		assert.equal((await w.apply.review.detail(mod, id)).can.vote, false);
		await assert.rejects(w.apply.review.vote(mod, id, 'accept'), refused('own'));
	});

	it('"later" moves an application to the end of your own stack only', async () => {
		await roles();
		await w.form();
		const a = await w.send(PLAYER, 'Lunevik');
		w.clock.now += 1000;
		const b = await w.send(NEWBIE, 'kitebox');
		const owner = await w.as(OWNER);
		await w.apply.review.later(owner, a, true);
		assert.deepEqual((await w.apply.review.stack(owner, null)).ids, [b, a]);
		assert.deepEqual((await w.apply.review.stack(await w.as(MOD), null)).ids, [a, b]);
		assert.deepEqual((await w.apply.review.list(owner, { status: 'later' })).items.map((i) => i.id), [a]);
	});

	it('lists page through and search safely', async () => {
		await w.form();
		const ids = [];
		for (const [id, name] of [[PLAYER, 'Lunevik'], [NEWBIE, 'kitebox'], [HELPER, 'Fernweh_']]) { ids.push(await w.send(id, name)); w.clock.now += 1000; }
		const owner = await w.as(OWNER);
		const first = await w.apply.review.list(owner, { status: 'waiting', limit: 2 });
		const second = await w.apply.review.list(owner, { status: 'waiting', limit: 2, before: first.next });
		assert.deepEqual([...first.items, ...second.items].map((i) => i.id), ids);
		assert.equal(second.next, null);
		assert.deepEqual((await w.apply.review.list(owner, { status: 'waiting', search: 'h_' })).items.map((i) => i.name), ['Fernweh_']);
		assert.equal((await w.apply.review.list(owner, { status: 'waiting', search: '%' })).items.length, 0);
		assert.equal((await w.apply.review.list(owner, { status: 'waiting', search: "' OR 1=1 --" })).items.length, 0);
	});

	it('old applications are deleted on time', async () => {
		await w.form((f) => { f.keepDays = { accepted: 30, rejected: 20 }; });
		const image = await w.apply.sending.addPicture(PLAYER, (await w.apply.forms.all())[0], 'builds', await picture());
		const yes = await w.send(PLAYER, 'Lunevik', { builds: [image] });
		const no = await w.send(NEWBIE, 'kitebox');
		const owner = await w.as(OWNER);
		await w.apply.review.comment(owner, yes, 'Knows Fernweh_');
		await w.apply.review.vote(owner, yes, 'accept');
		await w.apply.review.vote(owner, no, 'reject');
		w.clock.now += 20 * DAY - 1;
		await w.site.core.tidy();
		await w.apply.review.detail(owner, no);
		w.clock.now += 1;
		await w.site.core.tidy();
		await assert.rejects(w.apply.review.detail(owner, no), refused('not-found'));
		w.clock.now += 10 * DAY;
		await w.site.core.tidy();
		const kept = await w.apply.review.detail(owner, yes);
		assert.deepEqual([kept.name, kept.status, kept.answers, kept.comments, kept.votes.given], ['Lunevik', 'accepted', [], [], 0]);
		assert.equal((await w.apply.whitelist.accepted()).length, 1, 'still whitelisted');
		await assert.rejects(w.apply.pictures.read(owner, image), refused('not-found'));
		assert.equal(await w.apply.pictures.files.read(image), null, 'the file is gone too');
	});

	it('every action needs its right, checked in the logic itself', async () => {
		await roles({ [ROLE_SUP]: ['view'], [ROLE_MOD]: ['content'] });
		await w.form();
		const id = await w.send(PLAYER, 'Lunevik');
		const [helper, editor, player] = [await w.as(HELPER), await w.as(MOD), await w.as(PLAYER)];
		const { review, blocks, whitelist, phones } = w.apply;
		const deciding = [
			(u: User) => review.vote(u, id, 'accept'), (u: User) => review.undo(u, id), (u: User) => review.reopen(u, id), (u: User) => review.allowAgain(u, id), (u: User) => blocks.block(u, id), (u: User) => blocks.unblock(u, PLAYER),
			(u: User) => blocks.list(u), (u: User) => whitelist.requests(u), (u: User) => whitelist.decide(u, id, true), (u: User) => whitelist.takeBack(u, id)
		];
		const seeing = [
			(u: User) => review.stack(u, null), (u: User) => review.list(u, { status: 'waiting' }), (u: User) => review.counts(u), (u: User) => review.detail(u, id), (u: User) => review.later(u, id, true),
			(u: User) => review.comment(u, id, 'x'), (u: User) => review.deleteComment(u, 1), (u: User) => phones.code(u, 'c'.repeat(43))
		];
		for (const act of deciding) for (const user of [helper, editor, player]) await assert.rejects(act(user), refused('forbidden'));
		for (const act of seeing) for (const user of [editor, player]) await assert.rejects(act(user), refused('forbidden'));
		await review.comment(helper, id, 'I know them');
	});

	it('deleting an account takes what someone wrote as staff along, but no decision', async () => {
		await roles();
		await w.form((f) => { f.votes = { accept: 2, reject: 1 }; });
		const [mod, owner] = [await w.as(MOD), await w.as(OWNER)];
		const [open, done] = [await w.send(PLAYER, 'Lunevik'), await w.send(NEWBIE, 'kitebox')];
		await w.apply.review.vote(mod, open, 'accept', { note: 'nice' });
		await w.apply.review.comment(mod, open, 'I know them');
		w.clock.now += 1;
		await w.apply.review.vote(mod, done, 'reject');
		const out = (await w.site.core.accounts.exportOf(mod)).applications as { votes: { note: string }[]; comments: { text: string }[] };
		assert.deepEqual([out.votes.length, out.votes[0].note, out.comments[0].text], [2, 'nice', 'I know them']);
		await w.site.core.accounts.remove(mod);
		const detail = await w.apply.review.detail(owner, open);
		assert.deepEqual([detail.votes.given, detail.comments.length], [0, 0]);
		assert.equal((await w.apply.review.detail(owner, done)).decision?.by, 'Mika');
	});

	it('a problem with an old decision is forgotten when the application is opened again', async () => {
		await w.form();
		const owner = await w.as(OWNER);
		const id = await w.send(PLAYER, 'Lunevik');
		w.fake.users.get(PLAYER)!.blocksMessages = true;
		await w.apply.review.vote(owner, id, 'reject');
		w.clock.now += UNDO;
		await w.work();
		assert.equal((await w.apply.review.detail(owner, id)).failed.length, 1);
		await w.apply.review.reopen(owner, id);
		assert.equal((await w.apply.review.detail(owner, id)).failed.length, 0);
	});

	it('undoing a decision keeps the later check of the Minecraft name', async () => {
		await w.form();
		const owner = await w.as(OWNER);
		w.fake.mojangDown = true;
		const id = await w.send(PLAYER, 'Lunevik');
		await w.apply.review.vote(owner, id, 'accept');
		await w.apply.review.undo(owner, id);
		w.fake.mojangDown = false;
		w.clock.now += 6 * MINUTE;
		await w.work();
		assert.deepEqual((await w.apply.review.detail(owner, id)).flags, []);
	});

	it('heads of applicants are for staff who review', async () => {
		await roles({ [ROLE_MOD]: ['view'], [ROLE_SUP]: ['content'] });
		await w.form();
		const { uuid } = await w.apply.review.detail(await w.as(OWNER), await w.send(PLAYER, 'Lunevik'));
		assert.equal(await w.site.showsHead(uuid!, await w.as(MOD)), true);
		for (const visitor of [null, await w.as(HELPER), await w.as(NEWBIE)]) assert.equal(await w.site.showsHead(uuid!, visitor), false);
		assert.equal(await w.site.showsHead(crypto.randomUUID(), await w.as(MOD)), false);
	});

	it('the app signs in once per code, with its own secret, and loses access with the role', async () => {
		await roles();
		const verifier = 'v'.repeat(43);
		const challenge = createHash('sha256').update(verifier).digest('base64url');
		await assert.rejects(w.apply.phones.code(await w.as(PLAYER), challenge), refused('forbidden'));
		const code = await w.apply.phones.code(await w.as(MOD), challenge);
		const both = await Promise.all([w.apply.phones.signIn(code, verifier, 'Pixel 10'), w.apply.phones.signIn(code, verifier, 'Pixel 10')]);
		assert.equal(both.filter((t) => t !== null).length, 1);
		const token = both.find((t) => t !== null)!;
		assert.equal(await w.site.core.accounts.session(token, 'web'), null, 'an app token is no website login');
		assert.equal((await w.site.core.accounts.session(token, 'app'))?.name, 'Mika');
		assert.equal(await w.apply.phones.signIn(await w.apply.phones.code(await w.as(MOD), challenge), 'w'.repeat(43), 'x'), null);
		const late = await w.apply.phones.code(await w.as(MOD), challenge);
		w.clock.now += 3 * MINUTE;
		assert.equal(await w.apply.phones.signIn(late, verifier, 'x'), null);
		w.fake.users.get(MOD)!.roles = [];
		w.clock.now += 6 * MINUTE;
		assert.equal(await w.site.core.accounts.session(token, 'app'), null);
		w.fake.users.get(MOD)!.roles = [ROLE_MOD];
		w.clock.now += 6 * MINUTE;
		assert.equal(await w.site.core.accounts.session(token, 'app'), null, 'the phone has to be linked again');
	});

	const phone = async (id: string, prefs: object, name = id) => {
		const verifier = 'v'.repeat(43);
		const token = await w.apply.phones.signIn(await w.apply.phones.code(await w.as(id), createHash('sha256').update(verifier).digest('base64url')), verifier, 'Phone');
		const user = (await w.site.core.accounts.session(token!, 'app'))!;
		await w.apply.phones.setDevice(user, `push-token-of-${name}`, prefs);
		return user;
	};

	it('push: each, at most hourly, off, only some forms; never personal data', async () => {
		await roles();
		await w.form();
		await phone(OWNER, { new: 'each' });
		await phone(MOD, { new: 'hourly' });
		await phone(HELPER, { new: 'each', forms: [] });
		await w.send(PLAYER, 'Lunevik');
		await w.work();
		assert.deepEqual(w.pushes.map((p) => p.token).sort(), [`push-token-of-${OWNER}`, `push-token-of-${MOD}`].sort());
		assert.ok(!/Lune|harbour/.test(JSON.stringify(w.pushes)));
		w.pushes.length = 0;
		w.clock.now += 5 * MINUTE;
		await w.send(NEWBIE, 'kitebox');
		await w.work();
		await w.apply.remind();
		assert.deepEqual(w.pushes.map((p) => p.token), [`push-token-of-${OWNER}`]);
		w.clock.now += 56 * MINUTE;
		await w.apply.remind();
		await w.apply.remind();
		assert.deepEqual(w.pushes.slice(1).map((p) => p.data), [{ event: 'summary', count: '2' }]);
	});

	it('a phone that is unlinked gets nothing more', async () => {
		await w.form();
		const user = await phone(OWNER, { new: 'each' });
		assert.deepEqual(await w.apply.phones.device(user), { prefs: { new: 'each', comments: true, daily: null, forms: null }, registered: true });
		await assert.rejects(w.apply.phones.setDevice(user, 'short', undefined), refused('invalid'));
		await w.site.core.accounts.endPhone(await w.as(OWNER), user.session);
		assert.equal((await w.site.core.db.all(`SELECT * FROM ${w.apply.t.devices}`)).length, 0);
		await w.send(PLAYER, 'Lunevik');
		await w.work();
		assert.deepEqual(w.pushes, []);
	});

	it('push: one daily reminder at the chosen Berlin time, only when something waits', async () => {
		await w.form();
		await phone(OWNER, { new: 'off', daily: '18:00' });
		await w.apply.remind();
		assert.equal(w.pushes.length, 0, '12:00 in Berlin');
		w.clock.now += 6 * 60 * MINUTE;
		await w.apply.remind();
		assert.equal(w.pushes.length, 0, 'nothing waits');
		w.clock.now += 18 * 60 * MINUTE;
		await w.send(PLAYER, 'Lunevik');
		await w.work();
		await w.apply.remind();
		assert.equal(w.pushes.length, 0);
		w.clock.now += 6 * 60 * MINUTE;
		await w.apply.remind();
		await w.apply.remind();
		assert.deepEqual(w.pushes.map((p) => p.data), [{ event: 'daily', count: '1' }]);
	});

	it('push: comments go to those involved, and dead phones are dropped', async () => {
		await roles();
		await w.form((f) => { f.votes = { accept: 3, reject: 3 }; });
		const id = await w.send(PLAYER, 'Lunevik');
		await phone(MOD, { new: 'off' });
		const helper = await phone(HELPER, { new: 'off' });
		await w.apply.review.vote(await w.as(MOD), id, 'accept');
		await w.apply.review.comment(helper, id, 'Looks good');
		await w.work();
		assert.deepEqual(w.pushes, [{ token: `push-token-of-${MOD}`, data: { event: 'comment', application: id } }]);
		w.gone.add(`push-token-of-${MOD}`);
		await w.apply.review.comment(helper, id, 'Again');
		await w.work();
		assert.equal((await w.site.core.db.get(`SELECT token FROM ${w.apply.t.devices} WHERE user_id = ?`, [MOD]))?.token, null);
	});
});
