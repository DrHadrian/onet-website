/**
 * Everything the pages show, built from the documents the Minecraft server published and kept in memory until it
 * publishes again. The private account documents are not in here.
 */
import type { Catalog, Goal, PeriodId, Place, Player, PlayerRef, StatDef } from '../../stats/types.ts';
import type { Store } from './store.ts';

export interface Data {
	/** When the server last published; null: it never has, so there is nothing to show yet. */
	published: number | null;
	plugin: string;
	/** Days, weeks and months start in this zone: the server's, or the website's when it didn't send one. */
	timeZone: string;
	catalog: Catalog;
	/** Public profiles, by name. */
	players: Player[];
	boards: Record<string, Partial<Record<PeriodId, Place[]>>>;
	goals: Goal[];
	stat: Map<string, StatDef>;
	/** Lower-case name to public profile. */
	byName: Map<string, Player>;
	/** Lower-case name to everyone the documents name (profiles and places on boards). */
	known: Map<string, PlayerRef>;
	/** Everyone the documents name: the site may show their heads. */
	heads: Set<string>;
	/** Public profiles: the site may show their whole skin and link to them. */
	profiles: Set<string>;
}

const NOTHING: Catalog = { stats: [], categories: [], lists: [], periods: [], milestones: [], goals: [], settings: [] };

function parse<T>(body: string | undefined): Partial<T> {
	try {
		return (JSON.parse(body ?? '{}') ?? {}) as Partial<T>;
	} catch {
		return {};
	}
}

function zone(wanted: string | undefined, otherwise: string): string {
	try {
		return new Intl.DateTimeFormat('en', { timeZone: wanted ?? otherwise }).resolvedOptions().timeZone;
	} catch {
		return otherwise;
	}
}

const byLowerName = (a: { name: string }, b: { name: string }): number => a.name.toLowerCase().localeCompare(b.name.toLowerCase());

export function build(documents: { kind: string; id: string; body: string }[], published: number | null, plugin: string, timeZone: string): Data {
	const of = (kind: string) => documents.filter((d) => d.kind === kind);
	const catalog: Catalog = { ...NOTHING, ...parse<Catalog>(of('catalog')[0]?.body) };
	const boards = Object.fromEntries(of('board').map((d) => [d.id, parse<{ periods: Partial<Record<PeriodId, Place[]>> }>(d.body).periods ?? {}]));
	const players = of('player').map((d): Player => ({ name: '', firstSeen: 0, lastSeen: 0, stats: {}, week: {}, month: {}, lists: {}, visited: {}, milestones: {}, ...parse<Player>(d.body), uuid: d.id })).sort(byLowerName);

	const byName = new Map<string, Player>();
	for (const player of players) {
		const key = player.name.toLowerCase();
		// Someone may play under a name another player gave up: it leads to who was here last.
		if ((byName.get(key)?.lastSeen ?? -1) < player.lastSeen) byName.set(key, player);
	}
	const known = new Map<string, PlayerRef>([...byName].map(([key, { uuid, name }]) => [key, { uuid, name, public: true }]));
	const heads = new Set(players.map((p) => p.uuid));
	for (const place of Object.values(boards).flatMap((periods) => Object.values(periods).flat())) {
		heads.add(place.uuid);
		const key = place.name.toLowerCase();
		if (!known.has(key)) known.set(key, { uuid: place.uuid, name: place.name, public: false });
	}
	return {
		published, plugin, timeZone: zone(catalog.timeZone, timeZone), catalog, players, boards,
		goals: parse<{ goals: Goal[] }>(of('community')[0]?.body).goals ?? [],
		stat: new Map(catalog.stats.map((s) => [s.key, s])), byName, known, heads, profiles: new Set(players.map((p) => p.uuid))
	};
}

/** The current data; built again only after the server published something new. */
export class View {
	private readonly store: Store;
	private built: { revision: string; data: Promise<Data> } | null = null;
	constructor(store: Store) { this.store = store; }

	async data(): Promise<Data> {
		const { db, config } = this.store.core;
		const meta = await this.store.meta(db);
		const revision = meta.revision ?? '0';
		if (this.built?.revision !== revision) {
			// Until the first full sync is complete, only some of it is here: that counts as nothing yet.
			const documents = meta.sync === undefined ? Promise.resolve([]) : this.store.publicDocuments(db);
			const data = documents.then((list) => build(list, meta.sync === undefined ? null : Number(meta.last_publish), meta.plugin ?? '', config.timeZone));
			const built = { revision, data };
			this.built = built;
			data.catch(() => { if (this.built === built) this.built = null; });
		}
		return this.built!.data;
	}
}

/** Players whose name starts with or contains the query, starts-with first, at most `limit`. */
export function searchPlayers(data: Data, query: string, limit: number): PlayerRef[] {
	const q = query.trim().toLowerCase();
	if (q === '') return [];
	const later = (ref: PlayerRef) => Number(!ref.name.toLowerCase().startsWith(q));
	return [...data.known.values()].filter((ref) => ref.name.toLowerCase().includes(q)).sort((a, b) => later(a) - later(b) || byLowerName(a, b)).slice(0, limit);
}
