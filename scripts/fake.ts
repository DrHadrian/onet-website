/**
 * Pretend Discord and Mojang for tests and the demo, so the real login, roles, messages and name checks
 * run without touching either service. The website has no test login of its own.
 */
import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { upstreamUrl } from '../src/lib/server/core/heads.ts';
import { lookup } from '../src/lib/server/core/minecraft.ts';

const EPOCH = 1_420_070_400_000n;
export const snowflake = (at: number, n = 1): string => String(((BigInt(at) - EPOCH) << 22n) + BigInt(n));

export interface FakeUser { id: string; name: string; roles: string[] | null; blocksMessages?: boolean; /** Shown on the demo's login page. */ note?: string }

export class Fake {
	readonly users = new Map<string, FakeUser>();
	readonly accounts = new Map<string, string>([['Lunevik', '1'], ['mossbeard', '2'], ['Fernweh_', '3'], ['kitebox', '4'], ['Opaline', '5']]);
	readonly messages: { to: string; content: string }[] = [];
	guildRoles = [{ id: '900000000000000001', name: 'Moderator', position: 3 }, { id: '900000000000000002', name: 'Supporter', position: 2 }, { id: '900000000000000003', name: 'Player', position: 1 }];
	/** Who the next login is; empty: a page asks (the demo). */
	current = '';
	discordDown = false;
	mojangDown = false;
	/** The demo: names it doesn't know are looked up at the real Mojang, and their heads come from the real skin service. Offline, any name works. */
	real: { mojang: string; head: string; body: string } | null = null;
	private readonly found = new Set<string>();
	/** The demo's game: where a click on the link of `/profile link` leads. */
	gameLink: (() => string) | null = null;
	private logins = 0;
	private readonly codes = new Map<string, { user: string; challenge: string; redirect: string }>();
	private readonly server = createServer((request, response) => {
		void this.answer(request).then(({ status, body, location, html }) => {
			response.writeHead(status, location ? { location } : { 'content-type': html === undefined ? 'application/json' : 'text/html; charset=utf-8' });
			response.end(html ?? (body === undefined ? '' : JSON.stringify(body)));
		});
	});

	/** `host` 0.0.0.0 also lets other devices in the network in. */
	async start(port = 0, host = '127.0.0.1'): Promise<string> {
		await new Promise<void>((done, failed) => { this.server.once('error', failed); this.server.listen(port, host, done); });
		return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
	}
	/** The settings that point the site at these services. */
	settings(base: string): Record<string, string> {
		return { DISCORD_CLIENT_ID: '1', DISCORD_CLIENT_SECRET: 'secret', DISCORD_BOT_TOKEN: 'bot', DISCORD_GUILD_ID: '800000000000000000', DISCORD_API: `${base}/api`, DISCORD_AUTHORIZE: `${base}/authorize`, MOJANG_API: `${base}/mojang`, HEAD_URL: `${base}/head/{uuid}/{size}`, BODY_URL: `${base}/body/{uuid}` };
	}
	stop(): void { this.server.closeAllConnections(); this.server.close(); }

	static uuid(n: string): string { return createHash('md5').update(`player${n}`).digest('hex'); }

	private async answer(request: IncomingMessage): Promise<{ status: number; body?: unknown; location?: string; html?: string }> {
		const url = new URL(request.url ?? '/', 'http://fake');
		let raw = '';
		for await (const chunk of request) raw += String(chunk);
		const path = url.pathname;
		const auth = request.headers.authorization ?? '';
		if (path === '/game-link' && this.gameLink !== null) return { status: 302, location: this.gameLink() };
		if (path.startsWith('/mojang/')) {
			if (this.mojangDown) return { status: 503 };
			const asked = decodeURIComponent(path.slice(8));
			const name = [...this.accounts.keys()].find((n) => n.toLowerCase() === asked.toLowerCase());
			if (name === undefined && this.real !== null) {
				const player = await lookup(this.real.mojang, asked);
				if (player.state === 'unknown') return { status: 404, body: {} };
				if (player.state === 'unreachable') return { status: 200, body: { id: Fake.uuid(asked.toLowerCase()), name: asked } };
				this.found.add(player.uuid);
				return { status: 200, body: { id: player.uuid.replaceAll('-', ''), name: player.name } };
			}
			return name === undefined ? { status: 404, body: {} } : { status: 200, body: { id: Fake.uuid(this.accounts.get(name)!), name } };
		}
		const [, kind, uuid, size] = /^\/(head|body)\/([^/]+)(?:\/(\d+))?$/.exec(path) ?? [];
		if (this.real !== null && this.found.has(uuid)) return { status: 302, location: upstreamUrl(kind === 'head' ? this.real.head : this.real.body, uuid, Number(size)) };
		if (path === '/authorize') {
			const user = this.current || url.searchParams.get('as');
			if (!user) {
				const people = [...this.users.values()].map((u) => `<li><a href="/authorize?${new URLSearchParams([...url.searchParams, ['as', u.id]]).toString().replaceAll('&', '&amp;')}">${u.name}</a>${u.note ? `, ${u.note}` : ''}</li>`);
				return { status: 200, html: `<!doctype html><meta name="viewport" content="width=device-width"><title>Pretend Discord</title><h1>Pretend Discord</h1><p>Nothing here is sent to the real one. Log in as:</p><ul>${people.join('')}</ul>` };
			}
			this.logins += 1;
			const code = `code-${this.logins}`;
			const redirect = url.searchParams.get('redirect_uri')!;
			this.codes.set(code, { user, challenge: url.searchParams.get('code_challenge')!, redirect });
			return { status: 302, location: `${redirect}?code=${code}&state=${encodeURIComponent(url.searchParams.get('state')!)}` };
		}
		if (this.discordDown) return { status: 503, body: { message: 'down' } };
		if (path === '/api/oauth2/token') {
			const form = new URLSearchParams(raw);
			const code = this.codes.get(form.get('code') ?? '');
			this.codes.delete(form.get('code') ?? '');
			const ok = code !== undefined && form.get('client_secret') === 'secret' && form.get('redirect_uri') === code.redirect
				&& createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') === code.challenge;
			return ok ? { status: 200, body: { access_token: `user-${code.user}` } } : { status: 400, body: { message: 'invalid_grant' } };
		}
		if (path === '/api/users/@me') {
			const user = this.users.get(auth.replace('Bearer user-', ''));
			return user === undefined ? { status: 401, body: {} } : { status: 200, body: { id: user.id, username: user.name.toLowerCase(), global_name: user.name } };
		}
		if (auth !== 'Bot bot') return { status: 401, body: { message: 'Unauthorized' } };
		if (path === '/api/users/@me/channels') return { status: 200, body: { id: (JSON.parse(raw) as { recipient_id: string }).recipient_id } };
		const channel = /^\/api\/channels\/(\d+)\/messages$/.exec(path);
		if (channel !== null) {
			if (this.users.get(channel[1])?.blocksMessages) return { status: 403, body: { code: 50007, message: 'Cannot send messages to this user' } };
			this.messages.push({ to: channel[1], content: (JSON.parse(raw) as { content: string }).content });
			return { status: 200, body: {} };
		}
		if (/^\/api\/guilds\/\d+\/roles$/.test(path)) return { status: 200, body: this.guildRoles };
		const role = /^\/api\/guilds\/\d+\/members\/(\d+)(?:\/roles\/(\d+))?$/.exec(path);
		if (role !== null) {
			const user = this.users.get(role[1]);
			if (user === undefined || user.roles === null) return { status: 404, body: { code: 10007, message: 'Unknown Member' } };
			if (role[2] === undefined) return { status: 200, body: { roles: user.roles } };
			user.roles = user.roles.filter((r) => r !== role[2]);
			if (request.method === 'PUT') user.roles.push(role[2]);
			return { status: 204 };
		}
		return { status: 404, body: { message: 'not faked' } };
	}
}
