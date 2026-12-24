/** Talking to Discord: login, the roles of staff, messages to players and the role after an accept. */
import type { DiscordConfig } from './config.ts';

export interface DiscordUser { id: string; name: string }
export class DiscordError extends Error {
	readonly status: number;
	readonly code: number;
	/** Trying again later can't help (e.g. the player blocks messages). */
	readonly final: boolean;
	readonly retryAfter: number;
	constructor(status: number, code: number, message: string, retryAfter = 0) {
		super(message);
		this.status = status;
		this.code = code;
		this.retryAfter = retryAfter;
		this.final = status >= 400 && status < 500 && status !== 429 && status !== 401;
	}
}

const EPOCH = 1_420_070_400_000n;
/** When a Discord account was made; the id holds it. */
export const createdAt = (id: string): number => Number((BigInt(id) >> 22n) + EPOCH);

export class Discord {
	private readonly c: DiscordConfig | null;
	constructor(config: DiscordConfig | null) { this.c = config; }

	/** Whether people can log in at all. */
	get login(): boolean { return this.c !== null; }
	get bot(): boolean { return this.c?.bot != null; }
	private get app(): DiscordConfig {
		if (this.c === null) throw new DiscordError(400, 0, 'the Discord login is not set up');
		return this.c;
	}
	private get server(): { token: string; guildId: string } {
		if (this.c?.bot == null) throw new DiscordError(400, 0, 'the Discord bot is not set up');
		return this.c.bot;
	}

	authorizeUrl(redirectUri: string, state: string, challenge: string): string {
		const url = new URL(this.app.authorize);
		url.search = new URLSearchParams({
			client_id: this.app.clientId, response_type: 'code', redirect_uri: redirectUri, scope: 'identify',
			state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'none'
		}).toString();
		return url.toString();
	}

	/** The Discord user behind a login code. The access token is used once and thrown away. */
	async user(code: string, redirectUri: string, verifier: string): Promise<DiscordUser> {
		const token = await this.call('POST', '/oauth2/token', null, new URLSearchParams({
			client_id: this.app.clientId, client_secret: this.app.clientSecret, grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier
		})) as { access_token?: unknown };
		if (typeof token.access_token !== 'string') throw new DiscordError(502, 0, 'no access token');
		const me = await this.call('GET', '/users/@me', `Bearer ${token.access_token}`) as { id?: unknown; username?: unknown; global_name?: unknown };
		if (typeof me.id !== 'string' || !/^\d{15,22}$/.test(me.id)) throw new DiscordError(502, 0, 'no user id');
		const name = [me.global_name, me.username].find((n): n is string => typeof n === 'string' && n.trim() !== '') ?? 'Unknown';
		return { id: me.id, name: name.slice(0, 64) };
	}

	/** Whether they are on our Discord server, and with which roles. */
	async member(userId: string): Promise<{ roles: string[] } | null> {
		try {
			const member = await this.call('GET', `/guilds/${this.server.guildId}/members/${userId}`, this.auth()) as { roles?: unknown };
			return { roles: Array.isArray(member.roles) ? member.roles.filter((r): r is string => typeof r === 'string') : [] };
		} catch (error) {
			if (error instanceof DiscordError && error.status === 404) return null;
			throw error;
		}
	}

	async guildRoles(): Promise<{ id: string; name: string }[]> {
		const roles = await this.call('GET', `/guilds/${this.server.guildId}/roles`, this.auth()) as { id: string; name: string; position: number; managed?: boolean }[];
		return roles.filter((r) => r.id !== this.server.guildId && r.managed !== true).sort((a, b) => b.position - a.position).map(({ id, name }) => ({ id, name }));
	}

	async setRole(userId: string, roleId: string, on: boolean): Promise<void> {
		await this.call(on ? 'PUT' : 'DELETE', `/guilds/${this.server.guildId}/members/${userId}/roles/${roleId}`, this.auth());
	}

	async message(userId: string, content: string): Promise<void> {
		const channel = await this.call('POST', '/users/@me/channels', this.auth(), { recipient_id: userId }) as { id: string };
		// Texts written by staff must never ping anyone.
		await this.call('POST', `/channels/${channel.id}/messages`, this.auth(), { content: content.slice(0, 1900), allowed_mentions: { parse: [] } });
	}

	private auth(): string { return `Bot ${this.server.token}`; }

	private async call(method: string, path: string, authorization: string | null, body?: URLSearchParams | object): Promise<unknown> {
		const headers: Record<string, string> = { accept: 'application/json', 'user-agent': 'DiscordBot (https://o-net.live, 1)' };
		if (authorization !== null) headers.authorization = authorization;
		const form = body instanceof URLSearchParams;
		if (body !== undefined && !form) headers['content-type'] = 'application/json';
		const response = await fetch(`${this.app.api}${path}`, {
			method, headers, body: body === undefined ? undefined : form ? body : JSON.stringify(body), signal: AbortSignal.timeout(10_000), redirect: 'error'
		});
		const text = await response.text();
		let json: unknown = null;
		try { json = text === '' ? null : JSON.parse(text); } catch { /* an error page */ }
		if (!response.ok) {
			const e = (json ?? {}) as { code?: unknown; message?: unknown; retry_after?: unknown };
			throw new DiscordError(response.status, Number(e.code) || 0, String(e.message ?? `Discord answered ${response.status}`).slice(0, 150), Number(e.retry_after) || 0);
		}
		return json;
	}
}
