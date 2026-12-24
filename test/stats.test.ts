/** The stats behind the pages: what the oStats plugin sends, links from the game, settings, and what belongs to whom. */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { documents, play, STAR } from '../scripts/demo-stats.ts';
import { Plugin, type Doc } from '../scripts/plugin.ts';
import type { Endpoint } from '../src/lib/server/stats/endpoint.ts';
import { pages, type Stats } from '../src/lib/server/stats/index.ts';
import { BACKENDS, DAY, MINUTE, NEWBIE, PLAYER, refused, SECRET, world, type World } from './helpers.ts';

const STEVE = { uuid: '6f1d2a4e-8a4b-4c1e-9d55-0b6a8f1e2c3d', name: 'Steve' };
const ALEX = { uuid: '11111111-2222-4333-8444-555555555555', name: 'Alex' };
type Person = typeof STEVE;

const player = (p: Person, more: object = {}): Doc => ({ kind: 'player', id: p.uuid, doc: { ...p, stats: {}, ...more } });
const account = (p: Person, settings: object = { 'distance-unit': 'km' }): Doc => ({ kind: 'account', id: p.uuid, doc: { ...p, settings } });
const board = (stat: string, places: Person[]): Doc => ({ kind: 'board', id: stat, doc: { stat, periods: { week: places.map((p, i) => ({ ...p, rank: i + 1, value: 100 - i })) } } });
const catalog = (more: object = {}): Doc => ({ kind: 'catalog', id: 'main', doc: {
	stats: [{ key: 'life.fish', category: 'life', unit: 'count', history: true, better: 'more', leaderboard: true, names: { en: 'Fish', de: 'Fische' } }],
	settings: [
		{ key: 'distance-unit', type: 'choice', choices: ['km', 'blocks'], default: 'km', locked: false, names: { en: 'Distances', de: 'Entfernungen' } },
		{ key: 'hide', type: 'switch', choices: ['false', 'true'], default: 'false', locked: false, names: { en: 'Hide', de: 'Verbergen' } },
		{ key: 'fixed', type: 'switch', choices: ['false', 'true'], default: 'false', locked: true, names: { en: 'Fixed', de: 'Fest' } }
	], ...more
} });

for (const backend of BACKENDS) describe(`stats on ${backend.name}`, () => {
	let w: World;
	let stats: Stats;
	let plugin: Plugin;
	/** A game server talking to `site`, without a network. */
	const connect = (to: Stats, from = '10.0.0.1', secret = SECRET) => new Plugin('http://localhost', secret, (r) => to.serve(new URL(r.url).pathname.split('/').pop() as Endpoint, r, () => from), () => w.clock.now);
	beforeEach(async () => { w = await world(backend.url); stats = w.site.stats!; plugin = connect(stats); });
	const it = (name: string, run: () => Promise<void>) => test(name, async () => { try { await run(); } finally { await w.close(); } });
	const names = async () => (await stats.data()).players.map((p) => p.name);
	const send = async (request: Request, from = 'x', endpoint: Endpoint = 'poll') => { const r = await stats.serve(endpoint, request, () => from); return { status: r.status, text: await r.text() }; };
	/** Someone with a connected account the server has sent. */
	const settled = async () => {
		const user = await w.as(PLAYER);
		await plugin.full([catalog(), player(STEVE), account(STEVE)]);
		assert.ok((await stats.useLink(plugin.link(STEVE), user.id)).ok);
		return user;
	};

	// ---------------------------------------------------------------- publishing

	it('nothing published yet: no data, and that is no error', async () => {
		const data = await stats.data();
		assert.equal(data.published, null);
		assert.equal(data.timeZone, 'Europe/Berlin', 'the website’s, until the server says its own');
		for (const page of [pages.start(data), pages.boards(data, null), pages.milestones(data), pages.server(data), pages.compare(data, '', '', null)]) assert.ok(page);
		assert.equal(pages.board(data, 'life.fish', null), null);
	});

	it('a full sync stores everything; the next one drops what is not in it', async () => {
		await plugin.full([catalog({ timeZone: 'America/New_York' }), player(STEVE), player(ALEX), account(STEVE)]);
		const data = await stats.data();
		assert.equal(data.published, w.clock.now);
		assert.equal(data.plugin, '1.1.0');
		assert.equal(data.timeZone, 'America/New_York');
		assert.deepEqual(await names(), ['Alex', 'Steve']);
		assert.equal(await stats.data(), data, 'kept in memory until something new arrives');
		await plugin.full([player(STEVE, { lastSeen: 5 })], ['catalog:main']);
		assert.deepEqual(await names(), ['Steve'], 'seen at once, also within the same millisecond');
		assert.equal((await stats.data()).catalog.stats.length, 1, 'kept without being sent again');
	});

	it('updates need the confirmed sync, and change only what they name', async () => {
		await plugin.full([player(STEVE), player(ALEX)]);
		await plugin.update([player({ ...STEVE, name: 'Steve2' })], [`player:${ALEX.uuid}`]);
		assert.deepEqual(await names(), ['Steve2']);
		const stale = await plugin.post('publish', plugin.bodies('b'.repeat(32), false, [player(ALEX)])[0]);
		assert.deepEqual(stale, { status: 409, body: { error: 'resync' } });
		assert.deepEqual(await names(), ['Steve2'], 'nothing written');
	});

	it('a sync in several requests counts when it is complete', async () => {
		const long = 'x'.repeat(300_000);
		const parts = plugin.bodies('a'.repeat(32), true, [player(STEVE, { long }), player(ALEX, { long }), catalog(), account(STEVE)]);
		assert.deepEqual(parts.map((p) => (JSON.parse(p) as { phase: string }).phase), ['full-start', 'full-end']);
		assert.equal((await plugin.post('publish', parts[0])).status, 200);
		assert.equal((await stats.data()).published, null, 'half a server is not shown');
		assert.deepEqual(pages.suggestions(await stats.data(), 'steve'), []);
		assert.equal((await plugin.post('publish', parts[1].replaceAll('a'.repeat(32), 'c'.repeat(32)))).status, 409, 'the end of another sync');
		assert.equal((await plugin.post('publish', parts[1])).status, 200);
		assert.deepEqual(await names(), ['Alex', 'Steve']);
		// The next one keeps both by name, in three requests.
		const next = 'd'.repeat(32);
		const step = (phase: string, more: object) => plugin.post('publish', { protocol: 1, sync: next, phase, plugin: '1.1.0', put: [], keep: [], remove: [], ...more });
		assert.equal((await step('full-start', { keep: [`player:${STEVE.uuid}`] })).status, 200);
		assert.equal((await step('full-part', { keep: ['catalog:main'] })).status, 200);
		assert.deepEqual(await names(), ['Alex', 'Steve'], 'the old data stays until the end');
		assert.equal((await step('full-end', {})).status, 200);
		assert.deepEqual(await names(), ['Steve']);
	});

	it('keeping a document the website lost asks for everything again', async () => {
		await plugin.full([player(STEVE)]);
		const answer = await plugin.post('publish', plugin.bodies('b'.repeat(32), true, [], ['catalog:main', `player:${STEVE.uuid}`])[0]);
		assert.deepEqual(answer, { status: 409, body: { error: 'resync', forget: true } });
		assert.deepEqual(await names(), ['Steve'], 'nothing changed');
		await plugin.update([player(ALEX)]);
	});

	it('requests that make no sense are refused', async () => {
		await plugin.full([player(STEVE)]);
		const good = { protocol: 1, sync: plugin.sync, phase: 'update', plugin: '1.1.0', put: [], keep: [], remove: [] };
		const put = (kind: string, id: string, doc: unknown) => ({ ...good, put: [{ kind, id, doc }] });
		const wrong: unknown[] = [null, [], 'x', { ...good, protocol: 2 }, { ...good, sync: 'short' }, { ...good, phase: 'sideways' }, { ...good, put: 'nope' }, { ...good, put: [null] }, put('secrets', 'main', {}), put('player', 'not-a-uuid', { name: 'x' }),
			put('player', STEVE.uuid, { name: 'bad\u0000name' }), put('player', STEVE.uuid, { name: 'x'.repeat(33) }), put('player', STEVE.uuid, 'text'), put('board', '../etc', {}), put('catalog', 'other', {}), { ...good, keep: ['catalog:main'] }, { ...good, remove: ['player:x'] }];
		for (const body of wrong) assert.equal((await plugin.post('publish', JSON.stringify(body))).status, 400, JSON.stringify(body));
		for (const body of [null, { protocol: 1, ack: 'x' }, { protocol: 1, ack: [{ id: -1, result: 'applied' }] }, { protocol: 1, ack: [{ id: 1, result: 'maybe' }] }, { protocol: 9, ack: [] }]) assert.equal((await plugin.post('poll', JSON.stringify(body))).status, 400, JSON.stringify(body));
		assert.equal((await plugin.post('publish', { ...good, protocol: 2 })).body.error, 'protocol 2 is not supported, this website speaks 1: update the older one');
		assert.deepEqual(await names(), ['Steve']);
	});

	it('names are only ever text', async () => {
		const name = 'Robert\'); DROP TABLE x;--';
		await plugin.full([player({ ...ALEX, name })]);
		assert.deepEqual(pages.suggestions(await stats.data(), 'robert\'').map((p) => p.name), [name]);
		assert.deepEqual(pages.suggestions(await stats.data(), '%'), []);
	});

	// ---------------------------------------------------------------- who may talk to the endpoints

	it('unsigned, wrongly signed, old, repeated and oversized requests are refused, with a signed answer', async () => {
		const poll = { protocol: 1, ack: [] };
		assert.equal((await send(new Request('http://localhost/', { method: 'POST', body: JSON.stringify(poll) }))).status, 401);
		assert.equal((await send(plugin.request('poll', poll, { signedFor: 'publish' }))).status, 401, 'signed for the other endpoint');
		assert.equal((await send(connect(stats, 'x', `${SECRET}-other`).request('poll', poll))).status, 401);
		const old = await send(plugin.request('poll', poll, { at: w.clock.now - 10 * MINUTE }));
		assert.deepEqual([old.status, old.text], [401, '{"error":"timestamp too far off (check both clocks)"}']);
		const nonce = '1'.repeat(32);
		assert.equal((await send(plugin.request('poll', poll, { nonce }))).status, 200);
		assert.match((await send(plugin.request('poll', poll, { nonce }))).text, /replay/);
		assert.deepEqual(await plugin.post('poll', 'not json'), { status: 400, body: { error: 'the body is not JSON' } });
		assert.equal((await send(plugin.request('publish', 'x'.repeat(1_100_000)), 'x', 'publish')).status, 413);
	});

	it('many refused requests are slowed down, for their sender only', async () => {
		let last = 0;
		for (let i = 0; i < 31; i++) last = (await send(new Request('http://localhost/', { method: 'POST', body: '{}' }), 'attacker')).status;
		assert.equal(last, 429);
		await plugin.poll();
		const answer = await stats.serve('poll', plugin.request('poll', { protocol: 1, ack: [] }), () => { throw new Error('no address'); });
		assert.equal(answer.status, 200, 'a good request needs no address: the server may come past the proxy');
	});

	it('without the secret the endpoints say so, and old stats stay', async () => {
		await plugin.full([player(STEVE)]);
		const user = await w.as(PLAYER);
		await w.site.core.players.connect(w.site.core.db, user.id, STEVE);
		const { warn } = console;
		const warned: string[] = [];
		console.warn = (line: string) => void warned.push(line);
		const { Site } = await import('../src/lib/server/site.ts');
		const bare = await Site.open(w.site.core.config, { now: () => w.clock.now, env: {} });
		console.warn = warn;
		try {
			assert.match(warned.join(), /OSTATS_SECRET is not set/);
			const answer = await bare.stats!.serve('poll', plugin.request('poll', { protocol: 1, ack: [] }), () => 'x');
			assert.deepEqual([answer.status, await answer.json()], [503, { error: 'OSTATS_SECRET is not set on the website' }]);
			assert.equal((await bare.stats!.data()).players.length, 1);
			assert.deepEqual(await bare.stats!.readLink(plugin.link(STEVE)), { ok: false, reason: 'invalid' });
			w.clock.now += DAY;
			await bare.core.tidy();
			assert.equal(await bare.core.players.owner(STEVE.uuid), user.id, 'no account can arrive, so none is missing');
		} finally { await bare.core.db.close(); }
	});

	it('a secret that is too short turns off the stats, not the site', async () => {
		const { error } = console;
		console.error = () => {};
		const { Site } = await import('../src/lib/server/site.ts');
		const other = await Site.open(w.site.core.config, { env: { OSTATS_SECRET: 'short' } });
		console.error = error;
		assert.equal(other.stats, null);
		assert.match(other.broken.stats, /OSTATS_SECRET needs at least 32/);
		assert.equal(other.core.areas.find((a) => a.name === 'stats')!.showsHead, undefined, 'only its stand-in is left');
		await other.core.db.close();
	});

	// ---------------------------------------------------------------- links from the game

	it('a link can be looked at any number of times and used once', async () => {
		const user = await w.as(PLAYER);
		const token = plugin.link(STEVE);
		for (let i = 0; i < 2; i++) assert.deepEqual(await stats.readLink(token), { ok: true, ...STEVE });
		assert.equal(await w.site.core.players.owner(STEVE.uuid), null, 'looking connects nothing');
		assert.deepEqual(await stats.useLink(token, user.id), { ok: true, ...STEVE, from: null });
		assert.equal(await w.site.core.players.owner(STEVE.uuid), PLAYER);
		assert.deepEqual(await stats.readLink(token), { ok: false, reason: 'used' });
		assert.deepEqual(await stats.useLink(token, (await w.as(NEWBIE)).id), { ok: false, reason: 'used' });
		assert.equal(await w.site.core.players.owner(STEVE.uuid), PLAYER);
		const twice = plugin.link(ALEX);
		const both = await Promise.all([stats.useLink(twice, PLAYER), stats.useLink(twice, NEWBIE)]);
		assert.equal(both.filter((r) => r.ok).length, 1, 'at the same time, one wins');
	});

	it('foreign, expired, too long and revoked links are refused', async () => {
		const read = async (token: string) => { const r = await stats.readLink(token); return r.ok ? 'ok' : r.reason; };
		assert.equal(await read('garbage'), 'invalid');
		assert.equal(await read(connect(stats, 'x', `${SECRET}x`).link(STEVE)), 'invalid');
		assert.equal(await read(plugin.link(STEVE, { minutes: 24 * 60 })), 'invalid', 'ours are short');
		assert.equal(await read(plugin.link(STEVE, { at: w.clock.now + 10 * MINUTE })), 'invalid', 'from the future');
		const token = plugin.link(STEVE);
		w.clock.now += 6 * MINUTE;
		assert.equal(await read(token), 'expired');
		assert.deepEqual(await stats.useLink(token, (await w.as(PLAYER)).id), { ok: false, reason: 'expired' });
		assert.equal(await w.site.core.players.owner(STEVE.uuid), null);
	});

	it('an account moves to who proves it last; what the old owner left waiting goes', async () => {
		await settled();
		await stats.change(PLAYER, STEVE.uuid, 'hide', 'true');
		const other = await w.as(NEWBIE);
		assert.deepEqual(await stats.useLink(plugin.link(STEVE), other.id), { ok: true, ...STEVE, from: PLAYER });
		assert.deepEqual(await w.site.core.players.of(PLAYER), []);
		assert.deepEqual((await stats.account(STEVE.uuid)).waiting, {});
		await stats.change(NEWBIE, STEVE.uuid, 'hide', 'true');
		assert.deepEqual(await stats.useLink(plugin.link(STEVE), other.id), { ok: true, ...STEVE, from: null }, 'again, by the same person');
		assert.deepEqual((await stats.account(STEVE.uuid)).waiting, { hide: 'true' }, 'their own changes stay');
	});

	// ---------------------------------------------------------------- settings

	it('a change waits for the server, which applies or refuses it', async () => {
		await settled();
		const before = await stats.account(STEVE.uuid);
		assert.deepEqual([before.arrived, before.name, before.current, before.waiting, before.refused, before.online], [true, 'Steve', { 'distance-unit': 'km' }, {}, null, false]);
		assert.equal(before.definitions.length, 3);
		await stats.change(PLAYER, STEVE.uuid, 'distance-unit', 'blocks');
		await stats.change(PLAYER, STEVE.uuid, 'distance-unit', 'km');
		await stats.change(PLAYER, STEVE.uuid, 'hide', 'true');
		assert.deepEqual((await stats.account(STEVE.uuid)).waiting, { 'distance-unit': 'km', hide: 'true' });
		const changes = await plugin.poll((c) => (c.setting === 'hide' ? 'rejected' : 'applied'));
		assert.deepEqual(changes.map((c) => [c.uuid, c.type, c.setting, c.value]), [[STEVE.uuid, 'setting', 'distance-unit', 'km'], [STEVE.uuid, 'setting', 'hide', 'true']], 'the newer one replaced the older one');
		assert.equal((await plugin.poll()).length, 0, 'confirmed');
		const after = await stats.account(STEVE.uuid);
		assert.deepEqual([after.waiting, after.refused, after.online], [{}, { setting: 'hide', value: 'true' }, true]);
		await stats.change(PLAYER, STEVE.uuid, 'hide', 'true');
		await plugin.poll(() => 'applied');
		await plugin.poll();
		assert.equal((await stats.account(STEVE.uuid)).refused, null, 'only the last one counts');
		w.clock.now += 3 * MINUTE;
		assert.equal((await stats.account(STEVE.uuid)).online, false);
	});

	it('the server gets a change again until it confirms it, and confirms only once', async () => {
		await settled();
		await stats.change(PLAYER, STEVE.uuid, 'hide', 'true');
		const [first] = await plugin.poll();
		assert.deepEqual(await plugin.poll(() => 'applied'), [first]);
		await plugin.poll();
		await plugin.post('poll', { protocol: 1, ack: [{ id: first.id, result: 'rejected' }] });
		assert.equal((await stats.account(STEVE.uuid)).refused, null);
	});

	it('the demo’s game server applies changes and unlinking', async () => {
		const user = await w.as(PLAYER);
		await plugin.full(documents());
		await stats.useLink(plugin.link(STAR), user.id);
		await stats.change(user.id, STAR.uuid, 'distance-unit', 'blocks');
		await play(plugin);
		const after = await stats.account(STAR.uuid);
		assert.deepEqual([after.current['distance-unit'], after.online], ['blocks', true]);
		await play(plugin);
		assert.deepEqual((await stats.account(STAR.uuid)).waiting, {});
		await stats.unlink(user.id, STAR.uuid);
		await play(plugin);
		assert.equal((await stats.account(STAR.uuid)).arrived, false);
	});

	it('only the owner changes something, only what the server offers', async () => {
		await settled();
		await w.as(NEWBIE);
		await assert.rejects(stats.change(NEWBIE, STEVE.uuid, 'hide', 'true'), refused('forbidden'));
		await assert.rejects(stats.change(PLAYER, ALEX.uuid, 'hide', 'true'), refused('forbidden'), 'an account nobody has');
		await assert.rejects(stats.unlink(NEWBIE, STEVE.uuid), refused('forbidden'));
		for (const [setting, value] of [['web.linked', 'false'], ['hide', 'maybe'], ['fixed', 'true'], ['', '']]) await assert.rejects(stats.change(PLAYER, STEVE.uuid, setting, value), refused('invalid'), setting);
		await w.site.core.players.connect(w.site.core.db, PLAYER, ALEX);
		await assert.rejects(stats.change(PLAYER, ALEX.uuid, 'hide', 'true'), refused('invalid'), 'the server has not sent this account yet');
		assert.equal((await stats.account(ALEX.uuid)).arrived, false);
		assert.equal((await plugin.poll()).length, 0);
	});

	it('not too many changes: 30 a minute, 20 waiting', async () => {
		const user = await settled();
		for (let i = 0; i < 30; i++) await stats.change(user.id, STEVE.uuid, 'hide', String(i % 2 === 0));
		await assert.rejects(stats.change(user.id, STEVE.uuid, 'hide', 'true'), refused('too-many'));
		w.clock.now += 2 * MINUTE;
		await stats.change(user.id, STEVE.uuid, 'hide', 'true');
		const many = Array.from({ length: 21 }, (_, i) => ({ key: `s${i}`, type: 'switch', choices: ['true'], default: 'true', locked: false, names: { en: 's', de: 's' } }));
		await plugin.update([catalog({ settings: many })]);
		for (let i = 0; i < 19; i++) await stats.change(user.id, STEVE.uuid, `s${i}`, 'true');
		await assert.rejects(stats.change(user.id, STEVE.uuid, 's20', 'true'), refused('too-many'));
	});

	// ---------------------------------------------------------------- disconnecting

	it('unlinking on the website: gone at once, the server hears of it, older links are void', async () => {
		const user = await settled();
		const older = plugin.link(STEVE);
		await stats.change(user.id, STEVE.uuid, 'hide', 'true');
		await stats.unlink(user.id, STEVE.uuid);
		assert.deepEqual(await w.site.core.players.of(user.id), []);
		assert.deepEqual(await stats.readLink(older), { ok: false, reason: 'invalid' });
		assert.deepEqual((await plugin.poll()).map((c) => [c.uuid, c.type]), [[STEVE.uuid, 'unlink']], 'the other waiting change is dropped');
		w.clock.now += 1;
		assert.ok((await stats.useLink(plugin.link(STEVE), user.id)).ok);
		assert.deepEqual(await plugin.poll(), [], 'an old unlinking can’t undo a new connection');
	});

	it('/profile unlink in the game disconnects the account and logs nobody out', async () => {
		const user = await settled();
		const older = plugin.link(STEVE);
		await stats.change(user.id, STEVE.uuid, 'hide', 'true');
		const cookie = await w.site.core.accounts.signIn(w.fake.users.get(PLAYER)!, 'en');
		await plugin.update([], [`account:${STEVE.uuid}`]);
		assert.equal(await w.site.core.players.owner(STEVE.uuid), null);
		assert.ok(await w.site.core.accounts.session(cookie, 'web'));
		assert.deepEqual(await stats.readLink(older), { ok: false, reason: 'invalid' });
		assert.deepEqual(await plugin.poll(), []);
		// The same when a full sync leaves the account out.
		w.clock.now += 1;
		await stats.useLink(plugin.link(STEVE), user.id);
		await plugin.update([account(STEVE)]);
		await plugin.full([player(STEVE)]);
		assert.equal(await w.site.core.players.owner(STEVE.uuid), null);
	});

	it('an account the server never sends is disconnected after 15 minutes', async () => {
		const user = await settled();
		await stats.useLink(plugin.link(ALEX), user.id);
		w.clock.now += 14 * MINUTE;
		await w.site.core.tidy();
		assert.equal((await w.site.core.players.of(user.id)).length, 2);
		w.clock.now += 2 * MINUTE;
		await w.site.core.tidy();
		assert.deepEqual((await w.site.core.players.of(user.id)).map((p) => p.name), ['Steve']);
	});

	it('tidying: used links stay used while they live, old changes go', async () => {
		const user = await settled();
		const token = plugin.link(ALEX, { minutes: 60 });
		await stats.useLink(token, user.id);
		await w.site.core.tidy();
		assert.deepEqual(await stats.readLink(token), { ok: false, reason: 'used' });
		await stats.change(user.id, STEVE.uuid, 'hide', 'true');
		w.clock.now += 6 * DAY;
		await w.site.core.tidy();
		assert.equal((await plugin.poll()).length, 1);
		w.clock.now += 2 * DAY;
		await w.site.core.tidy();
		assert.equal((await plugin.poll()).length, 0, 'nobody came for it for a week');
	});

	// ---------------------------------------------------------------- whose data, whose head

	it('the download has the settings, profile, places and waiting changes of one’s own accounts only', async () => {
		const user = await settled();
		await plugin.update([player(ALEX), board('life.fish', [ALEX, STEVE])]);
		await stats.change(user.id, STEVE.uuid, 'hide', 'true');
		const out = (await w.site.core.accounts.exportOf(user)).stats as Record<string, unknown>[];
		assert.equal(out.length, 1);
		assert.deepEqual(out[0].settings, { 'distance-unit': 'km' });
		assert.deepEqual(out[0].places, [{ stat: 'life.fish', period: 'week', rank: 2, value: 99 }]);
		assert.equal((out[0].profile as Person).name, 'Steve');
		assert.equal((out[0].waitingChanges as { setting: string }[])[0].setting, 'hide');
		assert.ok(!JSON.stringify(out).includes('Alex'));
	});

	it('whoever had the account before is told, until they have seen it or a month is over', async () => {
		const { players } = w.site.core;
		const user = await settled();
		await w.as(NEWBIE);
		await stats.useLink(plugin.link(STEVE), NEWBIE);
		assert.deepEqual(await players.movedFrom(user.id), [{ uuid: STEVE.uuid, name: 'Steve', at: w.clock.now }]);
		assert.deepEqual(await players.movedFrom(NEWBIE), []);
		await players.seen(NEWBIE, STEVE.uuid);
		assert.equal((await players.movedFrom(user.id)).length, 1, 'only they can say so');
		assert.match(JSON.stringify(await w.site.core.accounts.exportOf(user)), /movedToSomeoneElse":\[\{"uuid"/);
		await players.seen(user.id, STEVE.uuid);
		assert.deepEqual(await players.movedFrom(user.id), []);
		await stats.useLink(plugin.link(STEVE), user.id);
		assert.equal((await players.movedFrom(NEWBIE)).length, 1);
		await stats.useLink(plugin.link(STEVE), NEWBIE);
		assert.deepEqual(await players.movedFrom(NEWBIE), [], 'theirs again');
		w.clock.now += 31 * DAY;
		await w.site.core.tidy();
		assert.deepEqual(await players.movedFrom(user.id), []);
	});

	it('deleting the website account drops what waits and tells the server to stop sending the private part', async () => {
		const user = await settled();
		await stats.change(user.id, STEVE.uuid, 'hide', 'true');
		await w.site.core.accounts.remove(user);
		assert.deepEqual((await plugin.poll()).map((c) => [c.uuid, c.type]), [[STEVE.uuid, 'unlink']]);
		assert.equal(await w.site.core.players.owner(STEVE.uuid), null);
		assert.deepEqual(await names(), ['Steve'], 'public stats come from the server');
	});

	it('heads of everyone the documents name, whole skins of public profiles, and nobody else’s', async () => {
		const hidden = { uuid: '99999999-2222-4333-8444-555555555555', name: 'Secretive' };
		await plugin.full([catalog(), player(STEVE), account(STEVE), account(hidden), board('life.fish', [ALEX, STEVE])]);
		const see = async (uuid: string) => [await w.site.showsHead(uuid, null), await stats.showsBody(uuid)];
		assert.deepEqual(await see(STEVE.uuid), [true, true]);
		assert.deepEqual(await see(ALEX.uuid), [true, false], 'on a board, but the profile is hidden');
		assert.deepEqual(await see(hidden.uuid), [false, false], 'only a private account document names them');
		const data = await stats.data();
		assert.ok(!JSON.stringify([...data.known.values(), data.players, data.boards]).includes('Secretive'));
		assert.deepEqual(pages.suggestions(data, 'secret'), []);
		assert.equal(pages.search(data, 'Secretive').exact, null);
		assert.equal(pages.profile(data, 'Secretive', { period: null, list: null, filter: '', all: false }, new Set()), null);
	});
});
