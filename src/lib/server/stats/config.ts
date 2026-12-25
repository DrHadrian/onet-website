import type { Env } from '../core/config.ts';

export interface StatsConfig {
	/** Shared with the oStats plugin (`website.secret` in its config.yml). Null: the game server can't send anything. */
	secret: string | null;
}

export const readStatsConfig = (env: Env): StatsConfig => ({ secret: env.secret('OSTATS_SECRET') });
