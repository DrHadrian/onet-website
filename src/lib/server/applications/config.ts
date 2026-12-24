/** The settings only applications have. */
import type { Env } from '../core/config.ts';

export interface ApplyConfig {
	/** An invite to our Discord server. */
	invite: string | null;
}

export function readApplyConfig(env: Env): ApplyConfig {
	return { invite: env.link('DISCORD_INVITE') };
}
