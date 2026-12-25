/** Settings from the environment. Everything that isn't set is off and reported, never guessed. A wrong value stops the start with a sentence that says what to fix. */
import { databaseConfig, type DatabaseConfig } from './db.ts';

export interface DiscordConfig {
	clientId: string; clientSecret: string;
	/** Both or neither: the bot reads roles and membership, sends results and gives roles. */
	bot: { token: string; guildId: string } | null;
	api: string; authorize: string;
}

export interface Config {
	/** The public address, without a path; null while testing on one's own computer. */
	origin: string | null;
	/** Made-up data and the page with all parts of the kit (`npm run demo`). */
	demo: boolean;
	database: DatabaseConfig;
	/** Uploaded pictures. */
	dataDir: string;
	/** Null: nobody can log in, everything public works. */
	discord: DiscordConfig | null;
	/** Discord ids of the owners. They can always do everything. */
	owners: string[];
	mojang: string;
	skins: { head: string; body: string };
	timeZone: string;
}

/** Reads single settings; an empty one counts as not set. The areas use it for their own. */
export class Env {
	private readonly env: Record<string, string | undefined>;
	constructor(env: Record<string, string | undefined>) { this.env = env; }
	get(name: string): string | null { return (this.env[name] ?? '').trim() || null; }
	/** Needed because `because` is set. */
	need(name: string, because: string): string {
		const value = this.get(name);
		if (value === null) throw new Error(`${name} must be set when ${because} is (see .env.example)`);
		return value;
	}
	link(name: string): string | null {
		const value = this.get(name);
		if (value !== null && !/^https?:\/\//.test(value)) throw new Error(`${name} must start with https://`);
		return value;
	}
	/** A secret two of our services share. */
	secret(name: string): string | null {
		const value = this.get(name);
		if (value !== null && value.length < 32) throw new Error(`${name} needs at least 32 characters`);
		return value;
	}
}

export function readConfig(from: Record<string, string | undefined>): Config {
	const env = new Env(from);
	const origin = env.get('ORIGIN');
	if (origin !== null && !/^https?:\/\/[^/]+\/?$/.test(origin)) throw new Error('ORIGIN must be an address without a path, like https://o-net.live');
	const owners = (env.get('OWNER_IDS') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
	if (owners.some((id) => !/^\d{15,22}$/.test(id))) throw new Error('OWNER_IDS must hold Discord user ids (numbers, separated by commas)');
	const timeZone = env.get('TIME_ZONE') ?? 'Europe/Berlin';
	try { new Intl.DateTimeFormat('en', { timeZone }); } catch { throw new Error(`TIME_ZONE "${timeZone}" doesn't exist; use one like Europe/Berlin`); }
	return {
		origin: origin === null ? null : new URL(origin).origin, demo: env.get('DEMO') === '1',
		database: databaseConfig(env.get('DATABASE_URL'), env.get('DATABASE_PREFIX')), dataDir: env.get('DATA_DIR') ?? './data',
		discord: discord(env), owners,
		mojang: env.link('MOJANG_API') ?? 'https://api.mojang.com/users/profiles/minecraft',
		skins: { head: env.link('HEAD_URL') ?? 'https://api.mcheads.org/head/{uuid}/{size}/hat', body: env.link('BODY_URL') ?? 'https://api.mcheads.org/avatar/{uuid}/right/240' },
		timeZone
	};
}

function discord(env: Env): DiscordConfig | null {
	const clientId = env.get('DISCORD_CLIENT_ID');
	if (clientId === null) return null;
	const token = env.get('DISCORD_BOT_TOKEN');
	return {
		clientId, clientSecret: env.need('DISCORD_CLIENT_SECRET', 'DISCORD_CLIENT_ID'),
		bot: token === null ? null : { token, guildId: env.need('DISCORD_GUILD_ID', 'DISCORD_BOT_TOKEN') },
		api: env.link('DISCORD_API') ?? 'https://discord.com/api/v10', authorize: env.link('DISCORD_AUTHORIZE') ?? 'https://discord.com/oauth2/authorize'
	};
}
