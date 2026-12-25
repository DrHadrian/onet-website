/** The documents oStats publishes (Documents.java in the plugin). */
import type { Text } from '../lang.ts';

export type Names = Text;
export type Unit = 'count' | 'milliseconds' | 'centimetres' | 'tenths-of-half-hearts';
export type Better = 'more' | 'less' | 'neutral';
export type PeriodId = 'all-time' | 'week' | 'month';

export interface StatDef {
	key: string;
	category: string;
	unit: Unit;
	history: boolean;
	better: Better;
	leaderboard: boolean;
	names: Names;
}

export interface Milestone {
	id: string;
	type: 'playtime' | 'days' | 'streaks' | 'stats' | 'community';
	stat: string;
	/** In the stat's stored unit. */
	value: number;
	announce?: 'player' | 'everyone';
}

export interface Catalog {
	stats: StatDef[];
	categories: { id: string; names: Names }[];
	lists: { id: string; of: 'items' | 'entities'; names: Names }[];
	periods: { id: PeriodId; names: Names }[];
	milestones: Milestone[];
	goals: Milestone[];
	/** The settings players can change on the website. */
	settings?: SettingDefinition[];
	/** The server's time zone for days, weeks and months. */
	timeZone?: string;
}

export interface SettingDefinition {
	key: string;
	type: 'switch' | 'choice';
	choices: string[];
	default: string;
	locked: boolean;
	names: Names;
	descriptions?: Names;
	choiceNames?: Record<string, Names>;
}

/** A linked player's private account: name and settings. */
export interface Account {
	uuid: string;
	name: string;
	settings: Record<string, string>;
}

export interface Player {
	uuid: string;
	name: string;
	firstSeen: number;
	lastSeen: number;
	stats: Record<string, number>;
	week: Record<string, number>;
	month: Record<string, number>;
	lists: Record<string, Record<string, number>>;
	visited: { biomes?: string[]; dimensions?: string[] };
	/** Milestone id to when it was reached (epoch ms); 0 = reached before it could be seen. */
	milestones: Record<string, number>;
}

export interface Place {
	rank: number;
	uuid: string;
	name: string;
	value: number;
}

export interface Goal {
	id: string;
	stat: string;
	value: number;
	total?: number;
	reached?: number;
}

/** A player as lists show them: public profile or not. */
export interface PlayerRef {
	uuid: string;
	name: string;
	/** False for players who hid their profile (they can still be on leaderboards). */
	public: boolean;
}
