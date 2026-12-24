/** What each page shows, put together from the data. Only what a page needs leaves the server. */
import type { Milestone, Names, PeriodId, Place, Player, PlayerRef, StatDef, Unit } from '../../stats/types.ts';
import { searchPlayers, type Data } from './data.ts';

/** The boards whose first three of this week are on the start page of the stats. */
const FIRST_BOARDS = ['playtime.active', 'mining.blocks', 'travel.total', 'life.fish'];
/** Server totals there. */
const FIRST_TOTALS = ['playtime.active', 'mining.blocks', 'travel.total'];
const DEATHS_BY = 'combat.deaths-by.';
const DIMENSIONS = ['normal', 'nether', 'the_end'] as const;
const MILESTONE_TYPES = ['playtime', 'days', 'streaks', 'stats'] as const;
/** Entries of a list on a profile before "Show all". */
const LIST_PAGE = 25;
const LATEST_MILESTONES = 8;
const NEXT_MILESTONES = 6;

export interface ShownPlace extends Place { public: boolean }
export interface Cause { key: string; names: Names; value: number }

const PERIODS: readonly PeriodId[] = ['all-time', 'week', 'month'];
const period = (wanted: string | null, otherwise: PeriodId): PeriodId => PERIODS.find((p) => p === wanted) ?? otherwise;
const shown = (d: Data, place: Place): ShownPlace => ({ ...place, public: d.profiles.has(place.uuid) });

/** A stat's value in a period; null when it isn't counted for this period or this player. */
function valueIn(player: Player, def: StatDef, when: PeriodId): number | null {
	if (when === 'all-time') return player.stats[def.key] ?? null;
	return def.history ? player[when][def.key] ?? null : null;
}

/** Death causes, the most common first. */
function causes(d: Data, count: (stat: string) => number): Cause[] {
	return d.catalog.stats.filter((s) => s.key.startsWith(DEATHS_BY)).map((s) => ({ key: s.key, names: s.names, value: count(s.key) }))
		.filter((c) => c.value > 0).sort((a, b) => b.value - a.value);
}

/** What the community goals count, over every player: one total per stat. */
function totals(d: Data): { key: string; names: Names; unit: Unit; total: number }[] {
	const seen = new Map<string, { key: string; names: Names; unit: Unit; total: number }>();
	for (const goal of d.goals) {
		const def = d.stat.get(goal.stat);
		if (def !== undefined && goal.total !== undefined && !seen.has(def.key)) seen.set(def.key, { key: def.key, names: def.names, unit: def.unit, total: goal.total });
	}
	return [...seen.values()];
}

export function start(d: Data) {
	return {
		leaders: FIRST_BOARDS.flatMap((key) => d.stat.get(key) ?? []).map(({ key, names, unit }) => ({ key, names, unit, places: (d.boards[key]?.week ?? []).slice(0, 3).map((p) => shown(d, p)) })),
		totals: totals(d).filter((t) => FIRST_TOTALS.includes(t.key)).sort((a, b) => FIRST_TOTALS.indexOf(a.key) - FIRST_TOTALS.indexOf(b.key)),
		profiles: d.players.length
	};
}

/** Every board with its first place. */
export function boards(d: Data, wanted: string | null) {
	const when = period(wanted, 'week');
	const groups = d.catalog.categories.map((category) => ({
		id: category.id, names: category.names,
		stats: d.catalog.stats.filter((s) => s.category === category.id && s.leaderboard).map((s) => {
			const on: PeriodId = s.history ? when : 'all-time';
			const first = d.boards[s.key]?.[on]?.[0];
			return { key: s.key, names: s.names, unit: s.unit, period: on, first: first === undefined ? null : shown(d, first) };
		})
	}));
	return { period: when, periods: d.catalog.periods, groups: groups.filter((g) => g.stats.length > 0) };
}

/** One board, or null when there is none for this stat. */
export function board(d: Data, stat: string, wanted: string | null) {
	const def = d.stat.get(stat);
	if (def === undefined || !def.leaderboard) return null;
	const when = def.history ? period(wanted, 'week') : 'all-time';
	return {
		stat: { names: def.names, unit: def.unit, history: def.history, better: def.better },
		category: d.catalog.categories.find((c) => c.id === def.category)?.names ?? null,
		period: when, periods: d.catalog.periods, places: (d.boards[stat]?.[when] ?? []).map((p) => shown(d, p))
	};
}

export interface ProfileOptions { period: string | null; list: string | null; filter: string; all: boolean }

/** A profile. `private`: someone the boards name, who hides their profile. Null: nobody the documents name. */
export function profile(d: Data, name: string, options: ProfileOptions, icons: Set<string>) {
	const player = d.byName.get(name.toLowerCase());
	if (player === undefined) {
		const ref = d.known.get(name.toLowerCase());
		return ref === undefined ? null : { state: 'private' as const, player: { uuid: ref.uuid, name: ref.name } };
	}
	const when = period(options.period, 'all-time');
	const stats = (key: string) => player.stats[key] ?? 0;
	const shops = d.catalog.categories.find((c) => c.id === 'shops');
	const shopsHidden = shops !== undefined && !('shops.sales' in player.stats);

	const categories = d.catalog.categories.filter((c) => c.id !== 'shops' || !shopsHidden).map((category) => {
		const defs = d.catalog.stats.filter((s) => s.category === category.id && !s.key.startsWith(DEATHS_BY));
		return {
			id: category.id, names: category.names,
			rows: defs.flatMap((def) => {
				const value = valueIn(player, def, when);
				if (value === null) return [];
				const rank = def.leaderboard ? d.boards[def.key]?.[when]?.find((p) => p.uuid === player.uuid)?.rank ?? null : null;
				return [{ key: def.key, names: def.names, unit: def.unit, value, rank, board: def.leaderboard }];
			}),
			allTimeOnly: when === 'all-time' ? [] : defs.filter((def) => !def.history).map((def) => def.names)
		};
	});

	// Shop milestones can't be reached visibly while the shop stats are hidden.
	const milestones = d.catalog.milestones.flatMap((m) => {
		const def = d.stat.get(m.stat);
		return def === undefined || (shopsHidden && def.category === 'shops') ? [] : [{ id: m.id, names: def.names, unit: def.unit, value: m.value, at: player.milestones[m.id] ?? null, current: Math.min(stats(m.stat), m.value) }];
	});
	const reached = milestones.flatMap((m) => (m.at === null ? [] : [{ ...m, at: m.at }])).sort((a, b) => b.at - a.at);
	const next = milestones.filter((m) => m.at === null).sort((a, b) => b.current / b.value - a.current / a.value);

	return {
		state: 'public' as const, period: when, periods: d.catalog.periods,
		player: { uuid: player.uuid, name: player.name, firstSeen: player.firstSeen, lastSeen: player.lastSeen, active: stats('playtime.active'), afk: stats('playtime.afk'), days: stats('days.played'), streak: stats('days.streak'), bestStreak: stats('days.best-streak') },
		quiet: when !== 'all-time' && !player[when]['playtime.active'] && !player[when]['playtime.afk'],
		names: { active: d.stat.get('playtime.active')?.names ?? null, days: d.stat.get('days.played')?.names ?? null, streak: d.stat.get('days.streak')?.names ?? null },
		categories, shopsHidden: shopsHidden ? shops.names : null, causes: causes(d, stats),
		visited: { biomes: player.visited.biomes ?? null, dimensions: player.visited.dimensions === undefined ? null : DIMENSIONS.map((id) => ({ id, seen: player.visited.dimensions!.includes(id) })) },
		milestones: { reached: reached.slice(0, LATEST_MILESTONES), count: reached.length, total: milestones.length, next: next.slice(0, NEXT_MILESTONES) },
		lists: d.catalog.lists.filter((l) => l.id in player.lists).map(({ id, names }) => ({ id, names })),
		list: list(d, player, options, icons)
	};
}

/** One of a player's full vanilla lists at a time, the highest first. */
function list(d: Data, player: Player, options: ProfileOptions, icons: Set<string>) {
	const lists = d.catalog.lists.filter((l) => l.id in player.lists);
	const chosen = lists.find((l) => l.id === options.list) ?? lists[0];
	if (chosen === undefined) return null;
	const entries = Object.entries(player.lists[chosen.id]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id, count]) => ({ id, count, icon: icons.has(id) }));
	return { id: chosen.id, of: chosen.of, entries, page: options.all ? entries.length : LIST_PAGE, filter: options.filter };
}
export type Profile = Extract<NonNullable<ReturnType<typeof profile>>, { state: 'public' }>;

export interface Compared { key: string; names: Names; unit: Unit; better: StatDef['better']; a: number; b: number }

export function compare(d: Data, a: string, b: string, wanted: string | null) {
	const when = period(wanted, 'all-time');
	const base = { a, b, period: when, periods: d.catalog.periods, names: [...d.byName.values()].map((p) => p.name) };
	if (a === '' || b === '') return { ...base, state: 'pick' as const };
	const [first, second] = [d.byName.get(a.toLowerCase()), d.byName.get(b.toLowerCase())];
	if (first === undefined || second === undefined) return { ...base, state: 'unavailable' as const, missing: first === undefined ? a : b };
	if (first.uuid === second.uuid) return { ...base, state: 'same' as const };
	/** Only what is counted for both: hidden shop stats of one hide them for the other too. */
	const rows = (of: (def: StatDef) => boolean): Compared[] => d.catalog.stats.filter(of).flatMap((s) => {
		const [va, vb] = [valueIn(first, s, when), valueIn(second, s, when)];
		return va === null || vb === null ? [] : [{ key: s.key, names: s.names, unit: s.unit, better: s.better, a: va, b: vb }];
	});
	const isCause = (s: StatDef) => s.key.startsWith(DEATHS_BY);
	return {
		...base, state: 'compare' as const,
		players: [first, second].map(({ uuid, name }) => ({ uuid, name })) as [Pick<PlayerRef, 'uuid' | 'name'>, Pick<PlayerRef, 'uuid' | 'name'>],
		categories: d.catalog.categories.map((c) => ({ id: c.id, names: c.names, rows: rows((s) => s.category === c.id && !isCause(s)) })).filter((c) => c.rows.length > 0),
		causes: rows(isCause).filter((r) => r.a > 0 || r.b > 0)
	};
}

export function milestones(d: Data) {
	const about = (m: Milestone) => ({ id: m.id, value: m.value, unit: d.stat.get(m.stat)?.unit ?? 'count' as const, names: d.stat.get(m.stat)?.names ?? { en: m.stat, de: m.stat } });
	return {
		goals: d.catalog.goals.map((m) => {
			const progress = d.goals.find((g) => g.id === m.id);
			return { ...about(m), total: progress?.total ?? null, reached: progress?.reached ?? null };
		}),
		groups: MILESTONE_TYPES.map((type) => ({
			type,
			milestones: d.catalog.milestones.filter((m) => m.type === type).map((m) => ({ ...about(m), everyone: m.announce === 'everyone', players: d.players.filter((p) => m.id in p.milestones).length }))
		})).filter((g) => g.milestones.length > 0),
		profiles: d.players.length
	};
}

export function server(d: Data) {
	const biomes = new Map<string, number>();
	for (const biome of d.players.flatMap((p) => p.visited.biomes ?? [])) biomes.set(biome, (biomes.get(biome) ?? 0) + 1);
	return {
		totals: totals(d), profiles: d.players.length,
		causes: causes(d, (stat) => d.players.reduce((sum, p) => sum + (p.stats[stat] ?? 0), 0)),
		dimensions: d.stat.has('explore.dimensions') ? DIMENSIONS.map((id) => ({ id, players: d.players.filter((p) => p.visited.dimensions?.includes(id)).length })) : null,
		biomes: d.stat.has('explore.biomes') ? [...biomes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 10).map(([id, players]) => ({ id, players })) : []
	};
}

/** The search without scripts. `exact`: someone has exactly this name. */
export function search(d: Data, q: string) {
	return { q, exact: d.known.get(q.toLowerCase())?.name ?? null, results: searchPlayers(d, q, 50) };
}

export const suggestions = (d: Data, q: string): PlayerRef[] => searchPlayers(d, q, 8);
