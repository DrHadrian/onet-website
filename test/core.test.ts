import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Area } from '../src/lib/server/core/core.ts';
import { finish, start } from '../src/lib/server/core/login.ts';
import { migrate, named } from '../src/lib/server/core/schema.ts';
import { Site } from '../src/lib/server/site.ts';
import { BACKENDS, DAY, HELPER, MINUTE, MOD, NEWBIE, OWNER, PLAYER, refused, ROLE_MOD, ROLE_SUP, world, type World } from './helpers.ts';

const UUID = '6f1d2a4e-8a4b-4c1e-9d55-0b6a8f1e2c3d';

for (const backend of BACKENDS) describe(`core on ${backend.name}`, () => {
	let w: World;
	beforeEach(async () => { w = await world(backend.url); });
	const it = (name: string, run: () => Promise<void>) => test(name, async () => { try { await run(); } finally { await w.close(); } });

	it('a login lasts 30 days, is renewed on use, and ends', async () => {
		const { accounts, db, t } = w.site.core;
		const value = await accounts.signIn(w.fake.users.get(PLAYER)!, 'de');
		const session = (await accounts.session(value, 'web'))!;
		assert.equal(session.name, 'Lune');
		assert.equal(session.lang, 'de');
		assert.deepEqual(session.rights, []);
		assert.equal(await accounts.session(value, 'app'), null, 'a website login is no app login');
		assert.equal(await accounts.session('x'.repeat(43), 'web'), null);
		assert.equal(await accounts.session("' OR 1=1 --", 'web'), null);
		assert.ok(!JSON.stringify(await db.all(`SELECT * FROM ${t.sessions}`)).includes(value), 'only the hash is stored');
		w.clock.now += 29 * DAY;
		assert.equal((await accounts.session(value, 'web'))!.renewed, true);
		w.clock.now += 29 * DAY;
		assert.ok(await accounts.session(value, 'web'), 'renewed, so still there after 58 days');
		w.clock.now += 31 * DAY;
		assert.equal(await accounts.session(value, 'web'), null);
		const next = await w.as(PLAYER);
		await accounts.endSession(next.session);
		assert.equal((await db.all(`SELECT * FROM ${t.sessions} WHERE id_hash = ?`, [next.session])).length, 0);
	});

	it('rights come from Discord roles, asked for again after five minutes', async () => {
		const { accounts } = w.site.core;
		await accounts.setRoleRights(await w.as(OWNER), { [ROLE_MOD]: ['decide'], [ROLE_SUP]: ['content'] });
		assert.deepEqual((await w.as(OWNER)).rights, ['view', 'decide', 'forms', 'content', 'settings']);
		assert.deepEqual((await w.as(MOD)).rights, ['view', 'decide'], 'deciding needs seeing');
		assert.deepEqual((await w.as(HELPER)).rights, ['content'], 'an editor of content sees no applications');
		assert.deepEqual((await w.as(PLAYER)).rights, []);
		const value = await accounts.signIn(w.fake.users.get(MOD)!, 'en');
		await accounts.session(value, 'web');
		w.fake.users.get(MOD)!.roles = [];
		assert.equal((await accounts.session(value, 'web'))!.rights.length, 2);
		w.clock.now += 6 * MINUTE;
		assert.deepEqual((await accounts.session(value, 'web'))!.rights, []);
		w.fake.users.get(HELPER)!.roles = null; // left the server
		w.clock.now += 6 * MINUTE;
		assert.deepEqual((await w.as(HELPER)).rights, []);
	});

	it('while Discord is down, known roles count for half an hour, then nobody but owners', async () => {
		const { accounts } = w.site.core;
		await accounts.setRoleRights(await w.as(OWNER), { [ROLE_MOD]: ['view'] });
		const value = await accounts.signIn(w.fake.users.get(MOD)!, 'en');
		await accounts.session(value, 'web');
		w.fake.discordDown = true;
		const quiet = console.error;
		console.error = () => {};
		try {
			w.clock.now += 20 * MINUTE;
			assert.deepEqual((await accounts.session(value, 'web'))!.rights, ['view']);
			w.clock.now += 20 * MINUTE;
			assert.deepEqual((await accounts.session(value, 'web'))!.rights, []);
			assert.equal((await w.as(OWNER)).rights.length, 5);
		} finally { console.error = quiet; }
	});

	it('only owners hand out the right to change settings', async () => {
		const { accounts } = w.site.core;
		const owner = await w.as(OWNER);
		await accounts.setRoleRights(owner, { [ROLE_MOD]: ['settings'] });
		const mod = await w.as(MOD);
		await assert.rejects(accounts.setRoleRights(mod, { [ROLE_MOD]: ['settings'], [ROLE_SUP]: ['settings'] }), refused('forbidden'));
		await assert.rejects(accounts.setRoleRights(mod, {}), refused('forbidden'), 'nor take it away');
		await accounts.setRoleRights(mod, { [ROLE_MOD]: ['settings'], [ROLE_SUP]: ['view', 'nonsense'] });
		assert.deepEqual(await accounts.roleRights(), { [ROLE_MOD]: ['settings'], [ROLE_SUP]: ['view'] });
		await assert.rejects(accounts.setRoleRights(await w.as(PLAYER), {}), refused('forbidden'));
		await assert.rejects(accounts.setRoleRights(owner, { admin: ['view'] }), refused('invalid'));
		assert.equal((await w.site.core.history(owner))[0].name, 'Mika');
		await assert.rejects(w.site.core.history(await w.as(PLAYER)), refused('forbidden'));
	});

	it('a Minecraft account belongs to one person at a time; one person can have several', async () => {
		const { players, db } = w.site.core;
		await w.as(PLAYER); await w.as(NEWBIE);
		await players.connect(db, PLAYER, { uuid: UUID, name: 'Lunevik' });
		w.clock.now += 1;
		await players.connect(db, PLAYER, { uuid: UUID.replace('6', '7'), name: 'LuneAlt' });
		assert.deepEqual((await players.of(PLAYER)).map((p) => p.name), ['Lunevik', 'LuneAlt']);
		assert.deepEqual(await players.connect(db, PLAYER, { uuid: UUID, name: 'Lunevik2' }), { from: null }, 'again, with a new name');
		assert.deepEqual(await players.connect(db, NEWBIE, { uuid: UUID, name: 'Lunevik2' }), { from: PLAYER });
		assert.deepEqual((await players.of(PLAYER)).map((p) => p.name), ['LuneAlt']);
		assert.equal(await players.owner(UUID), NEWBIE);
		await players.disconnect(db, UUID);
		assert.equal(await players.owner(UUID), null);
	});

	it('download has everything, deletion leaves nothing', async () => {
		const { core } = w.site;
		const forgotten: string[] = [];
		core.areas.push({ name: 'pretend', exportOf: async (id) => ({ id }), forget: async (id) => { forgotten.push(id); }, showsHead: async (_, visitor) => visitor?.id === OWNER } satisfies Area);
		const user = await w.as(PLAYER);
		await core.players.connect(core.db, PLAYER, { uuid: UUID, name: 'Lunevik' });
		const out = await core.accounts.exportOf(user);
		assert.deepEqual(out.pretend, { id: PLAYER });
		assert.match(JSON.stringify(out), /Lunevik/);
		assert.equal(await w.site.showsHead(UUID, user), true, 'one’s own head');
		assert.equal(await w.site.showsHead(UUID, null), false, 'not to strangers: that would say the account exists here');
		assert.equal(await w.site.showsHead(UUID, await w.as(OWNER)), true, 'an area may show it');
		await core.accounts.remove(user);
		assert.deepEqual(forgotten, [PLAYER]);
		for (const table of Object.values(core.t)) assert.ok(!JSON.stringify(await core.db.all(`SELECT * FROM ${table}`)).includes(PLAYER), table);
	});

	it('tidying forgets idle people, but not those an area needs or with a Minecraft account', async () => {
		const { core } = w.site;
		for (const id of [PLAYER, NEWBIE, MOD]) await w.as(id);
		core.areas.splice(0, core.areas.length, { name: 'pretend', needs: async (id) => id === NEWBIE });
		await core.players.connect(core.db, MOD, { uuid: UUID, name: 'Mika' });
		await core.tidy();
		assert.equal((await core.db.all(`SELECT id FROM ${core.t.users}`)).length, 3);
		w.clock.now += 61 * DAY;
		await core.tidy();
		assert.deepEqual((await core.db.all<{ id: string }>(`SELECT id FROM ${core.t.users}`)).map((u) => u.id).sort(), [MOD, NEWBIE].sort());
		assert.equal((await core.db.all(`SELECT * FROM ${core.t.sessions}`)).length, 0);
	});

	it('jobs run once, are tried again later, and show what failed for good', async () => {
		const { jobs, db, now } = w.site.core;
		const seen: unknown[] = [];
		let broken = true;
		jobs.handle('pretend.ok', async (job) => { seen.push(job.payload); });
		jobs.handle('pretend.shaky', async () => { if (broken) throw new Error('away'); seen.push('shaky'); });
		await jobs.add(db, 'pretend.ok', 'a', { n: 1 }, now());
		await jobs.add(db, 'pretend.shaky', 'b', {}, now());
		await jobs.add(db, 'pretend.nobody', 'c', {}, now());
		await jobs.add(db, 'pretend.ok', 'late', { n: 2 }, now() + DAY);
		assert.equal((await Promise.all([jobs.work(), jobs.work()])).reduce((a, b) => a + b), 1, 'two workers, one job done once');
		assert.deepEqual(seen, [{ n: 1 }]);
		broken = false;
		await jobs.work();
		assert.equal(seen.length, 1, 'not before its time');
		w.clock.now += 3 * MINUTE;
		await jobs.work();
		assert.deepEqual(seen, [{ n: 1 }, 'shaky']);
		await jobs.cancel(db, 'late');
		w.clock.now += 2 * DAY;
		await jobs.work();
		assert.equal(seen.length, 2, 'cancelled');
		broken = true;
		await jobs.add(db, 'pretend.shaky', 'b', {}, now());
		for (let i = 0; i < 9; i++) { await jobs.work(); w.clock.now += 7 * 60 * MINUTE; }
		assert.deepEqual(await jobs.failed('b'), [{ kind: 'pretend.shaky', error: 'away' }]);
	});

	it('starts again on the same database, refuses a newer one, and updates an older one', async () => {
		const { core } = w.site;
		await core.setMeta('kept', 'yes');
		const again = await Site.open(core.config);
		assert.equal(await again.core.meta('kept'), 'yes');
		await again.core.db.close();
		const t = named(core.config.database.prefix, 'pretend', ['things']);
		const schema = { version: 1, tables: () => ({ things: 'id INTEGER NOT NULL PRIMARY KEY' }) };
		await migrate(core.db, core.config.database.prefix, 'pretend', schema, t);
		await migrate(core.db, core.config.database.prefix, 'pretend', { ...schema, version: 2, steps: { 2: async (db) => { await db.run(`ALTER TABLE ${t.things} ADD COLUMN name VARCHAR(10) NULL`); } } }, t);
		await core.db.run(`INSERT INTO ${t.things} (id, name) VALUES (1, 'new')`);
		await assert.rejects(migrate(core.db, core.config.database.prefix, 'pretend', schema, t), /newer version/);
	});
});

test('the Discord login: only the browser that started it can finish it', () => {
	const begun = start('/apply/smp?page=2');
	const answer = (o: Record<string, string>) => new URLSearchParams(o);
	const ok = finish(begun.cookie, answer({ state: begun.state, code: 'abc' }));
	assert.ok(ok.ok && ok.next === '/apply/smp?page=2' && ok.code === 'abc');
	assert.deepEqual(finish(undefined, answer({ state: begun.state, code: 'abc' })), { ok: false, error: 'failed', next: '/' });
	assert.deepEqual(finish('not json', answer({ state: 'x', code: 'abc' })), { ok: false, error: 'failed', next: '/' });
	assert.equal(finish(begun.cookie, answer({ state: start('/').state, code: 'abc' })).ok, false);
	assert.deepEqual(finish(begun.cookie, answer({ state: begun.state, error: 'access_denied' })), { ok: false, error: 'cancelled', next: '/apply/smp?page=2' });
	assert.equal(finish(begun.cookie, answer({ state: begun.state })).ok, false);
	const away = finish(start('https://evil.example').cookie, answer({}));
	assert.equal(away.next, '/');
});
