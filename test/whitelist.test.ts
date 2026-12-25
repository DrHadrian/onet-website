/** Who the network lets in: accepted players and their second accounts. And the settings only this area has. */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keys } from '../src/lib/i18n/index.ts';
import { Env } from '../src/lib/server/core/config.ts';
import { readApplyConfig } from '../src/lib/server/applications/config.ts';
import { readPushPrefs } from '../src/lib/server/applications/phones.ts';
import { UNDO } from '../src/lib/server/applications/index.ts';
import { applyWorld, type ApplyWorld } from './applying.ts';
import { BACKENDS, DAY, MOD, NEWBIE, OWNER, PLAYER, refused, ROLE_MOD } from './helpers.ts';

for (const backend of BACKENDS) describe(`whitelist on ${backend.name}`, () => {
	let w: ApplyWorld;
	beforeEach(async () => { w = await applyWorld(backend.url); });
	const it = (name: string, run: () => Promise<void>) => test(name, async () => { try { await run(); } finally { await w.close(); } });
	const names = async () => (await w.apply.whitelist.accepted()).map((p) => p.name).sort();
	async function accept(id: string, name: string): Promise<string> {
		const application = await w.send(id, name);
		await w.apply.review.vote(await w.as(OWNER), application, 'accept');
		w.clock.now += UNDO;
		await w.work();
		w.fake.messages.length = 0;
		return application;
	}

	it('an accepted player asks for a second account, staff allows it, and the player hears about it', async () => {
		await w.form();
		await accept(PLAYER, 'Lunevik');
		const [owner, player] = [await w.as(OWNER), await w.as(PLAYER)];
		const asked = await w.apply.whitelist.request(player, 'mossbeard');
		assert.deepEqual([asked.name, asked.status], ['mossbeard', 'waiting']);
		assert.deepEqual(await names(), ['Lunevik'], 'not before staff allows it');
		const { waiting, allowed } = await w.apply.whitelist.requests(owner);
		assert.deepEqual([waiting.length, waiting[0].by, waiting[0].main, allowed.length], [1, 'Lune', 'Lunevik', 0]);
		await w.apply.whitelist.decide(owner, asked.id, true);
		assert.deepEqual(await names(), ['Lunevik', 'mossbeard']);
		assert.equal((await w.apply.whitelist.requestsOf(PLAYER))[0].status, 'allowed');
		await assert.rejects(w.apply.whitelist.decide(owner, asked.id, false), refused('conflict'));
		await w.work();
		assert.deepEqual(w.fake.messages, [{ to: PLAYER, content: 'Your second account mossbeard is allowed now.' }]);
		await w.apply.whitelist.takeBack(owner, asked.id);
		await w.work();
		assert.deepEqual(await names(), ['Lunevik']);
		assert.match(w.fake.messages[1].content, /no longer allowed/);
		assert.deepEqual((await w.site.core.history(owner)).filter((h) => h.action.startsWith('account.')).map((h) => h.action), ['account.taken', 'account.allowed']);
	});

	it('an accepted player who deletes their account stays on the whitelist, with nothing else kept', async () => {
		await w.form();
		const application = await accept(PLAYER, 'Lunevik');
		const [owner, player] = [await w.as(OWNER), await w.as(PLAYER)];
		const { id } = await w.apply.whitelist.request(player, 'mossbeard');
		await w.apply.whitelist.decide(owner, id, true);
		await w.apply.whitelist.request(player, 'kitebox');
		await w.apply.review.comment(owner, application, 'Builds well.');
		await w.site.core.accounts.remove(player);
		assert.deepEqual(await names(), ['Lunevik', 'mossbeard'], 'still let in, the waiting request is gone');
		for (const table of Object.values(w.apply.t)) assert.ok(!JSON.stringify(await w.site.core.db.all(`SELECT * FROM ${table}`)).includes(PLAYER), table);
		assert.ok((await w.site.core.history(owner)).filter((h) => h.action.startsWith('account.')).every((h) => h.detail === 'mossbeard'), 'the history doesn’t say whose account it was');
		const kept = await w.site.core.db.get<{ answers: string; user_name: string; user_id: string; discord_days: number }>(`SELECT answers, user_name, user_id, discord_days FROM ${w.apply.t.applications} WHERE id = ?`, [application]);
		assert.deepEqual([kept?.answers, kept?.user_name, kept?.user_id.startsWith('gone-'), Number(kept?.discord_days)], ['{}', '', true, 0]);
		assert.deepEqual(await w.site.core.db.all(`SELECT * FROM ${w.apply.t.comments}`), []);
		w.clock.now += 31 * DAY;
		await w.site.core.tidy();
		assert.deepEqual(await names(), ['Lunevik', 'mossbeard'], 'tidying keeps them');
	});

	it('refusing says so, in the player’s language, and leaves room for another', async () => {
		await w.form();
		await accept(PLAYER, 'Lunevik');
		const [owner, player] = [await w.as(OWNER), await w.as(PLAYER, 'de')];
		const { id } = await w.apply.whitelist.request(player, 'mossbeard');
		await w.apply.whitelist.decide(owner, id, false);
		await w.work();
		assert.match(w.fake.messages[0].content, /^Dein zweiter Account mossbeard wurde nicht erlaubt/);
		await w.apply.whitelist.request(player, 'mossbeard');
		w.clock.now += 31 * DAY;
		await w.site.core.tidy();
		assert.deepEqual((await w.apply.whitelist.requestsOf(PLAYER)).map((r) => r.status), ['waiting'], 'the refused one is forgotten after a month');
	});

	it('who may ask, and for what', async () => {
		await w.form();
		const player = await w.as(PLAYER);
		await assert.rejects(w.apply.whitelist.request(player, 'mossbeard'), refused('forbidden'), 'not accepted');
		const application = await w.send(PLAYER, 'Lunevik');
		await w.apply.review.vote(await w.as(OWNER), application, 'accept');
		await assert.rejects(w.apply.whitelist.request(player, 'mossbeard'), refused('forbidden'), 'the decision can still be undone');
		w.clock.now += UNDO;
		await assert.rejects(w.apply.whitelist.request(player, 'NobodyHere'), refused('invalid'));
		await assert.rejects(w.apply.whitelist.request(player, '../x'), refused('invalid'));
		await assert.rejects(w.apply.whitelist.request(player, 'lunevik'), refused('active'), 'already on the list');
		w.fake.mojangDown = true;
		await assert.rejects(w.apply.whitelist.request(player, 'mossbeard'), refused('unreachable'));
		w.fake.mojangDown = false;
		const results = await Promise.allSettled([w.apply.whitelist.request(player, 'mossbeard'), w.apply.whitelist.request(player, 'mossbeard')]);
		assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1, 'once, also with two clicks');
		await w.apply.whitelist.request(player, 'Fernweh_');
		const last = await Promise.allSettled([w.apply.whitelist.request(player, 'kitebox'), w.apply.whitelist.request(player, 'Opaline')]);
		assert.equal(last.filter((r) => r.status === 'fulfilled').length, 1, 'at most three, also at the same moment');
		await assert.rejects(w.apply.whitelist.request(player, 'Opaline'), refused('too-many'));
		const mine = await w.apply.whitelist.requestsOf(PLAYER);
		await assert.rejects(w.apply.whitelist.cancel(await w.as(NEWBIE), mine[0].id), refused('not-found'));
		await w.apply.whitelist.cancel(player, mine[0].id);
		assert.equal((await w.apply.whitelist.requestsOf(PLAYER)).length, 2);
		await w.apply.blocks.block(await w.as(OWNER), application);
		await assert.rejects(w.apply.whitelist.request(player, 'Opaline'), refused('blocked'));
	});

	it('two people can’t get the same account, and nobody decides for themselves', async () => {
		await w.site.core.accounts.setRoleRights(await w.as(OWNER), { [ROLE_MOD]: ['decide'] });
		await w.form();
		await accept(PLAYER, 'Lunevik');
		await accept(MOD, 'kitebox');
		const [owner, mod] = [await w.as(OWNER), await w.as(MOD)];
		const [a, b] = [await w.apply.whitelist.request(await w.as(PLAYER), 'mossbeard'), await w.apply.whitelist.request(mod, 'mossbeard')];
		await assert.rejects(w.apply.whitelist.decide(mod, b.id, true), refused('own'));
		await w.apply.whitelist.decide(mod, a.id, true);
		await assert.rejects(w.apply.whitelist.decide(owner, b.id, true), refused('conflict'));
		await w.apply.whitelist.decide(owner, b.id, false);
	});

	it('a second account only counts while its owner is accepted', async () => {
		const form = await w.form();
		const application = await accept(PLAYER, 'Lunevik');
		const [owner, player] = [await w.as(OWNER), await w.as(PLAYER)];
		await w.apply.whitelist.decide(owner, (await w.apply.whitelist.request(player, 'mossbeard')).id, true);
		await w.apply.review.reopen(owner, application);
		assert.deepEqual(await names(), []);
		await w.apply.review.vote(owner, application, 'accept');
		assert.deepEqual(await names(), [], 'not while it can be undone');
		w.clock.now += UNDO;
		assert.deepEqual(await names(), ['Lunevik', 'mossbeard']);
		const definition = structuredClone(form.definition);
		definition.whitelist = false;
		await w.apply.forms.save(owner, form.id, form.version, 'smp', definition);
		assert.deepEqual(await names(), [], 'the form doesn’t lead to the whitelist any more');
		const out = (await w.site.core.accounts.exportOf(player)).applications as { secondAccounts: { name: string }[] };
		assert.equal(out.secondAccounts[0].name, 'mossbeard');
		await w.site.core.accounts.remove(player);
		assert.equal((await w.site.core.db.all(`SELECT * FROM ${w.apply.t.accounts}`)).length, 0);
	});

	it('the settings page hears from every area which connections work', async () => {
		const lines = await w.site.core.health(await w.as(OWNER));
		assert.deepEqual(Object.fromEntries(lines.map((l) => [l.name, l.state])), { origin: 'ok', login: 'ok', bot: 'ok', stats: 'bad', push: 'off', whitelist: 'off', invite: 'off' });
		for (const { name } of lines) assert.ok((keys as string[]).includes(`health.${name}`), `health.${name} has no text`);
		w.fake.discordDown = true;
		assert.equal((await w.site.core.health(await w.as(OWNER))).find((l) => l.name === 'bot')?.state, 'bad');
		await assert.rejects(w.site.core.health(await w.as(PLAYER)), refused('forbidden'));
	});
});

test('this area’s settings say clearly what is wrong', () => {
	const read = (env: Record<string, string>) => readApplyConfig(new Env(env));
	assert.deepEqual(read({}), { networkToken: null, firebase: null, appUrl: null, appVersion: 0 });
	assert.throws(() => read({ NETWORK_TOKEN: 'short' }), /32 characters/);
	assert.throws(() => read({ APP_URL: 'javascript:alert(1)' }), /https/);
	assert.throws(() => read({ APP_VERSION: 'v3' }), /APP_VERSION/);
	assert.throws(() => read({ FIREBASE_CREDENTIALS: './x.json' }), /FIREBASE_API_KEY must be set when FIREBASE_CREDENTIALS is/);
});
test('phone settings: nonsense becomes the default', () => {
	assert.deepEqual(readPushPrefs(null), { new: 'each', comments: true, daily: null, forms: null });
	assert.deepEqual(readPushPrefs({ new: 'x', daily: '25:00', forms: [1, 'a'], comments: false }), { new: 'each', comments: false, daily: null, forms: ['a'] });
});
test('Firebase: the app gets its values, and an unreadable account file shows', async () => {
	const file = join(tmpdir(), `onet-firebase-${process.pid}.json`);
	writeFileSync(file, JSON.stringify({ project_id: 'onet', client_email: 'x@example', private_key: 'x' }));
	const values = { FIREBASE_API_KEY: 'k', FIREBASE_APP_ID: 'a', FIREBASE_SENDER_ID: 's' };
	const { Site } = await import('../src/lib/server/site.ts');
	const { readConfig } = await import('../src/lib/server/core/config.ts');
	for (const [path, expected, state] of [[file, { projectId: 'onet', apiKey: 'k', appId: 'a', senderId: 's' }, 'ok'], ['/nothing/here.json', null, 'bad']] as const) {
		const env = { DATABASE_URL: 'sqlite::memory:', FIREBASE_CREDENTIALS: path, ...values };
		const site = await Site.open(readConfig(env), { env });
		assert.deepEqual(await site.applications!.pushConfig(), expected);
		assert.equal((await site.applications!.health())[0].state, state);
		await site.core.db.close();
	}
	rmSync(file);
});
