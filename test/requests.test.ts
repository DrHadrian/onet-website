import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readConfig } from '../src/lib/server/core/config.ts';
import { cookieOptions, headers, localPath, ownProof, readBody, readPrefs, sameSite, writePrefs } from '../src/lib/server/core/requests.ts';

const LIVE = 'https://o-net.live';
const request = (method: string, given: Record<string, string> = {}) => new Request('http://localhost:3000/me', { method, headers: { host: 'localhost:3000', ...given } });

test('with ORIGIN set, only exactly that address may change something', () => {
	for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
		assert.equal(sameSite(request(method, { origin: LIVE }), LIVE), true, method);
		for (const origin of ['http://o-net.live', 'https://o-net.live.evil.example', 'https://apply.o-net.live', 'http://localhost:3000', 'null', 'nonsense']) assert.equal(sameSite(request(method, { origin }), LIVE), false, `${method} from ${origin}`);
		assert.equal(sameSite(request(method), LIVE), false, `${method} without Origin`);
		assert.equal(sameSite(request(method, { 'content-type': 'text/plain' }), null), false, `${method} without Origin while testing`);
	}
	assert.equal(sameSite(request('GET'), LIVE), true);
	assert.equal(sameSite(request('HEAD'), LIVE), true);
});
test('without ORIGIN, the address in the browser counts', () => {
	assert.equal(sameSite(request('POST', { origin: 'http://localhost:3000' }), null), true);
	assert.equal(sameSite(request('POST', { origin: 'http://192.168.178.20:3000', host: '192.168.178.20:3000' }), null), true);
	assert.equal(sameSite(request('POST', { origin: 'http://localhost:3001' }), null), false);
});
test('only interfaces with their own proof skip that check', () => {
	for (const path of ['/api/server/publish', '/api/server/poll', '/api/app/v1/me', '/api/network/accepted']) assert.equal(ownProof(path), true, path);
	for (const path of ['/', '/me', '/api/server', '/api/serverx/publish', '/api/stats/search', '/x/api/server/poll', new URL('http://x/api/server/%2e%2e/%2e%2e/me').pathname]) assert.equal(ownProof(path), false, path);
});
test('going back never leaves the site', () => {
	assert.equal(localPath('/stats?x=1'), '/stats?x=1');
	for (const path of ['//evil.example', 'https://evil.example', '/\\evil.example', '/\t/evil.example', 'x', '', null, 5, '/' + 'x'.repeat(600)]) assert.equal(localPath(path), '/', String(path));
});
test('cookies are for this site only, and Secure with https', () => {
	assert.deepEqual(cookieOptions(LIVE, 60), { path: '/', httpOnly: true, sameSite: 'lax', secure: true, maxAge: 60 });
	assert.equal(cookieOptions(null, 60).secure, false);
	assert.equal(headers(LIVE)['Strict-Transport-Security'], 'max-age=31536000');
	assert.equal(headers('http://localhost:3000')['Strict-Transport-Security'], undefined);
	assert.equal(headers(null)['Strict-Transport-Security'], undefined);
});
test('language, colours and distances: chosen, else the browser’s, nonsense ignored', () => {
	const jar = new Map<string, string>();
	const cookies = { get: (n: string) => jar.get(n), set: (n: string, v: string) => void jar.set(n, v), delete: (n: string) => void jar.delete(n) };
	const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };
	assert.deepEqual(readPrefs(cookies, 'de-DE,de;q=0.9'), { lang: 'de', mode: null, unit: 'km' });
	assert.deepEqual(readPrefs(cookies, null), { lang: 'en', mode: null, unit: 'km' });
	writePrefs(cookies, form({ lang: 'en', mode: 'dark' }), null);
	assert.deepEqual(readPrefs(cookies, 'de'), { lang: 'en', mode: 'dark', unit: 'km' });
	writePrefs(cookies, form({ lang: 'fr', mode: 'pink' }), null);
	assert.deepEqual(readPrefs(cookies, 'de'), { lang: 'en', mode: 'dark', unit: 'km' });
	writePrefs(cookies, form({ mode: 'system' }), null);
	assert.equal(readPrefs(cookies, 'de').mode, null);
	writePrefs(cookies, form({ unit: 'blocks' }), null);
	assert.deepEqual(readPrefs(cookies, 'de'), { lang: 'en', mode: null, unit: 'blocks' }, 'the rest stays');
	writePrefs(cookies, form({ unit: 'miles' }), null);
	assert.equal(readPrefs(cookies, 'de').unit, 'blocks');
});
test('settings: an empty one counts as not set, a wrong one says what to fix', () => {
	assert.equal(readConfig({ ORIGIN: ' ' }).origin, null);
	assert.equal(readConfig({ ORIGIN: 'https://o-net.live/' }).origin, LIVE);
	assert.equal(readConfig({}).discord, null, 'the site starts without Discord; only logging in is off');
	assert.equal(readConfig({}).skins.head, 'https://api.mcheads.org/head/{uuid}/{size}/hat', 'the face with hat; /avatar/ would be a whole body');
	const discord = { DISCORD_CLIENT_ID: '1', DISCORD_CLIENT_SECRET: 's' };
	assert.equal(readConfig(discord).discord?.bot, null);
	const wrong: [Record<string, string>, RegExp][] = [
		[{ ORIGIN: 'o-net.live' }, /ORIGIN must be/], [{ ORIGIN: 'https://o-net.live/site' }, /without a path/], [{ OWNER_IDS: 'adrian' }, /OWNER_IDS/], [{ DISCORD_CLIENT_ID: '1' }, /DISCORD_CLIENT_SECRET must be set/],
		[{ ...discord, DISCORD_BOT_TOKEN: 'x' }, /DISCORD_GUILD_ID must be set/], [{ TIME_ZONE: 'Berlin' }, /TIME_ZONE "Berlin"/], [{ DATABASE_URL: 'postgres://x' }, /DATABASE_URL must start/], [{ DATABASE_PREFIX: 'a-b;' }, /DATABASE_PREFIX/], [{ HEAD_URL: 'javascript:1' }, /HEAD_URL must start/]
	];
	for (const [env, message] of wrong) assert.throws(() => readConfig(env), message);
});

test('a body is read up to its limit, also without a length header', async () => {
	const stream = (sizes: number[]) => new ReadableStream<Uint8Array>({ start(c) { for (const n of sizes) c.enqueue(new Uint8Array(n)); c.close(); } });
	const post = (sizes: number[], given: Record<string, string> = {}) => new Request('http://localhost:3000/x', { method: 'POST', body: stream(sizes), headers: given, duplex: 'half' } as RequestInit);
	assert.equal((await readBody(post([4, 6]), 10))?.length, 10);
	assert.equal(await readBody(post([4, 7]), 10), null, 'too long, chunked');
	assert.equal(await readBody(post([1], { 'content-length': '11' }), 10), null, 'too long by its header');
	assert.equal((await readBody(new Request('http://localhost:3000/x', { method: 'POST' }), 10))?.length, 0, 'no body');
});
