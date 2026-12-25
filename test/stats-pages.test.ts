/** What the pages of the stats are made of, from the demo's data and from very little or odd data. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documents } from '../scripts/demo-stats.ts';
import type { Doc } from '../scripts/plugin.ts';
import { build, searchPlayers } from '../src/lib/server/stats/data.ts';
import { pages } from '../src/lib/server/stats/index.ts';

const make = (docs: Doc[], zone = 'Europe/Berlin') => build(docs.filter((d) => d.kind !== 'account').map(({ kind, id, doc }) => ({ kind, id, body: JSON.stringify(doc) })), 1, '1.1.0', zone);
const demo = make(documents());
const PLAIN = { period: null, list: null, filter: '', all: false };
const NONE = new Set<string>();
const open = (data: typeof demo, name: string, options = {}, icons = NONE) => {
	const found = pages.profile(data, name, { ...PLAIN, ...options }, icons);
	assert.ok(found?.state === 'public', name);
	return found;
};
const someone = (n: number, more: object = {}): Doc => { const uuid = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`; return { kind: 'player', id: uuid, doc: { uuid, name: `Player${n}`, stats: {}, ...more } }; };

test('the start page: three leaders each, totals over everyone', () => {
	const page = pages.start(demo);
	assert.deepEqual(page.leaders.map((l) => [l.key, l.places.length]), [['playtime.active', 3], ['mining.blocks', 3], ['travel.total', 3], ['life.fish', 3]]);
	assert.deepEqual(page.totals.map((t) => t.key), ['playtime.active', 'mining.blocks', 'travel.total']);
	assert.equal(page.profiles, 152);
});
test('the search: names that start with it first, then those that contain it, never too many', () => {
	const names = searchPlayers(demo, 'CRAFT', 50).map((p) => p.name.toLowerCase());
	assert.ok(names.length > 2);
	const later = names.findIndex((n) => !n.startsWith('craft'));
	assert.ok(names.slice(later === -1 ? names.length : later).every((n) => !n.startsWith('craft') && n.includes('craft')));
	assert.deepEqual(pages.suggestions(demo, '  '), []);
	assert.equal(pages.suggestions(demo, 'e').length, 8);
	assert.equal(pages.search(demo, 'e').results.length, 50);
	assert.equal(pages.search(demo, 'amber_CRAFT').exact, 'Amber_craft');
	assert.equal(searchPlayers(demo, 'MangroveOtter', 8)[0].public, false, 'on a board, without a public profile');
});
test('leaderboards: this week first, stats without history all time', () => {
	const all = pages.boards(demo, 'nonsense');
	assert.equal(all.period, 'week');
	const stats = all.groups.flatMap((g) => g.stats);
	assert.equal(stats.length, 40);
	assert.ok(stats.some((s) => s.period === 'all-time') && stats.some((s) => s.period === 'week'));
	assert.equal(pages.boards(demo, 'month').period, 'month');
	const board = pages.board(demo, 'playtime.active', 'all-time')!;
	assert.equal(board.places.length, 98);
	assert.deepEqual(board.places.map((p) => p.rank).slice(0, 3), [1, 2, 3]);
	const fixed = demo.catalog.stats.find((s) => s.leaderboard && !s.history)!;
	assert.equal(pages.board(demo, fixed.key, 'week')!.period, 'all-time');
	assert.equal(pages.board(demo, 'nonsense', null), null);
	assert.equal(pages.board(demo, demo.catalog.stats.find((s) => !s.leaderboard)!.key, null), null);
});
test('a profile: every value, rank, milestones and one list at a time', () => {
	const page = open(demo, 'amber_CRAFT', {}, new Set(['stone']));
	assert.equal(page.player.name, 'Amber_craft');
	const values = page.categories.flatMap((c) => c.rows);
	assert.ok(values.length > 30 && values.every((v) => !v.key.startsWith('combat.deaths-by.')));
	assert.equal(page.causes[0].key, 'combat.deaths-by.mob');
	assert.equal(page.causes.reduce((s, c) => s + c.value, 0), 34);
	assert.ok(page.milestones.reached.length <= 8 && page.milestones.next.length <= 6 && page.milestones.count >= page.milestones.reached.length);
	const ratios = page.milestones.next.map((m) => m.current / m.value);
	assert.deepEqual(ratios, [...ratios].sort((a, b) => b - a), 'the nearest first');
	const counts = page.list!.entries.map((e) => e.count);
	assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
	assert.ok(page.list!.entries.every((e) => e.icon === (e.id === 'stone')), 'only icons that are there');
	assert.equal(page.list!.page, 25);
	assert.equal(open(demo, 'Amber_craft', { list: 'killed', all: true }).list!.id, 'killed');
	const week = open(demo, 'Amber_craft', { period: 'week' });
	assert.ok(week.categories.some((c) => c.allTimeOnly.length > 0));
});
test('hidden parts stay hidden: private profiles, shop stats', () => {
	assert.deepEqual(pages.profile(demo, 'mangroveotter', PLAIN, NONE), { state: 'private', player: { uuid: demo.known.get('mangroveotter')!.uuid, name: 'MangroveOtter' } });
	assert.equal(pages.profile(demo, 'Nobody', PLAIN, NONE), null);
	const hiding = demo.players.find((p) => !('shops.sales' in p.stats))!;
	const showing = demo.players.find((p) => 'shops.sales' in p.stats)!;
	const page = open(demo, hiding.name);
	assert.ok(page.shopsHidden !== null && !page.categories.some((c) => c.id === 'shops'));
	assert.ok(open(demo, showing.name).milestones.total > page.milestones.total);
	const both = pages.compare(demo, hiding.name, showing.name, null);
	assert.ok(both.state === 'compare' && !both.categories.some((c) => c.id === 'shops'), 'nor through a comparison');
});
test('comparing: names, periods, and why it doesn’t work', () => {
	const [a, b] = demo.players.map((p) => p.name);
	const page = pages.compare(demo, a.toUpperCase(), b, 'week');
	assert.ok(page.state === 'compare' && page.period === 'week' && page.players[0].name === a);
	assert.equal(pages.compare(demo, a, '', null).state, 'pick');
	assert.equal(pages.compare(demo, a, a.toLowerCase(), null).state, 'same');
	const missing = pages.compare(demo, a, 'MangroveOtter', null);
	assert.ok(missing.state === 'unavailable' && missing.missing === 'MangroveOtter');
	assert.ok(!page.names.includes('MangroveOtter'), 'not offered either');
});
test('milestones and the server in numbers count public profiles', () => {
	const page = pages.milestones(demo);
	assert.deepEqual(page.groups.map((g) => g.type), ['playtime', 'days', 'streaks', 'stats']);
	assert.equal(page.goals.length, 7);
	const first = page.groups[0].milestones[0];
	assert.equal(first.players, demo.players.filter((p) => first.id in p.milestones).length);
	const server = pages.server(demo);
	assert.equal(new Set(server.totals.map((t) => t.key)).size, server.totals.length, 'one total per stat');
	assert.ok(server.biomes.length === 10 && server.causes.length > 4 && server.dimensions![0].players <= 152);
});
test('one player and an empty catalog are enough for every page', () => {
	const data = make([someone(1)]);
	assert.deepEqual(open(data, 'player1').milestones, { reached: [], count: 0, total: 0, next: [] });
	assert.equal(open(data, 'player1').list, null);
	assert.deepEqual(pages.start(data), { leaders: [], totals: [], profiles: 1 });
	assert.deepEqual(pages.boards(data, null).groups, []);
	assert.deepEqual(pages.milestones(data), { goals: [], groups: [], profiles: 1 });
	assert.equal(pages.server(data).dimensions, null);
});
test('two players with one name: it leads to who was here last, and lists have it once', () => {
	const data = make([someone(1, { name: 'Same', lastSeen: 50 }), someone(2, { name: 'same', lastSeen: 90 }), someone(3, { name: 'SAME', lastSeen: 10 })]);
	assert.equal(open(data, 'same').player.uuid.at(-1), '2');
	assert.deepEqual(pages.compare(data, '', '', null).names, ['same']);
	assert.equal(data.heads.size, 3);
});
test('a time zone nobody knows and broken JSON do no harm', () => {
	const zoned = (timeZone?: string) => make([{ kind: 'catalog', id: 'main', doc: { timeZone } }], 'Asia/Tokyo').timeZone;
	assert.equal(zoned('America/New_York'), 'America/New_York');
	assert.equal(zoned('Mars/Base'), 'Asia/Tokyo');
	assert.equal(zoned(), 'Asia/Tokyo');
	assert.equal(build([{ kind: 'catalog', id: 'main', body: '{' }, { kind: 'board', id: 'x', body: 'null' }], 1, '', 'UTC').catalog.stats.length, 0);
});
