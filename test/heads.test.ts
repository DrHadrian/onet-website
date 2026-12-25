import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { headSize, imageResponse, parseUuid, SkinCache, upstreamUrl } from '../src/lib/server/core/heads.ts';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const UUID = '6f1d2a4e-8a4b-4c1e-9d55-0b6a8f1e2c3d';

function stub(answers: (() => Response)[]) {
	const calls: string[] = [];
	const fetcher = (async (url: string | URL | Request) => {
		calls.push(String(url));
		const next = answers.shift();
		if (next === undefined) throw new Error('offline');
		return next();
	}) as typeof fetch;
	return { calls, fetcher };
}

const png = () => new Response(PNG, { headers: { 'content-type': 'image/png' } });

test('only well-formed UUIDs and sensible sizes are accepted', () => {
	assert.equal(parseUuid(UUID.toUpperCase()), UUID);
	for (const bad of ['', 'steve', '../../etc/passwd', `${UUID}x`, '6f1d2a4e8a4b4c1e9d550b6a8f1e2c3d', `${UUID}?a=b`]) {
		assert.equal(parseUuid(bad), null, bad);
	}
	assert.equal(headSize('48'), 48);
	assert.equal(headSize('80'), 96, 'rounded up to a fetched size');
	assert.equal(headSize('1'), 32);
	assert.equal(headSize('9999'), 256, 'at most the largest');
	for (const bad of ['0', '-1', '12px', '', '1e3', '99999']) {
		assert.equal(headSize(bad), null, bad);
	}
	assert.equal(upstreamUrl('https://x.example/{uuid}/{size}?u={uuid}', UUID, 64), `https://x.example/${UUID}/64?u=${UUID}`);
});

test('an image is fetched once and then served from memory until it is stale', async () => {
	let now = 1_000;
	const { calls, fetcher } = stub([png, png]);
	const cache = new SkinCache({ fetch: fetcher, now: () => now, ttl: 10_000 });
	const first = await cache.get('https://skins.example/a');
	assert.deepEqual(first?.body, PNG);
	assert.equal(first?.type, 'image/png');
	await cache.get('https://skins.example/a');
	assert.equal(calls.length, 1, 'from memory');
	now += 10_001;
	await cache.get('https://skins.example/a');
	assert.equal(calls.length, 2, 'fetched again when stale');
});

test('requests for the same image at the same time share one fetch', async () => {
	const { calls, fetcher } = stub([png]);
	const cache = new SkinCache({ fetch: fetcher });
	const [a, b] = await Promise.all([cache.get('https://skins.example/a'), cache.get('https://skins.example/a')]);
	assert.equal(calls.length, 1);
	assert.deepEqual(a, b);
});

test('when the service fails, the last image stays; without one the answer is nothing, retried later', async () => {
	let now = 0;
	const { calls, fetcher } = stub([png]);
	const cache = new SkinCache({ fetch: fetcher, now: () => now, ttl: 100, retry: 50 });
	await cache.get('https://skins.example/a');
	now = 200;
	assert.deepEqual((await cache.get('https://skins.example/a'))?.body, PNG, 'kept while the service is down');
	assert.equal(await cache.get('https://skins.example/b'), null);
	assert.equal(await cache.get('https://skins.example/b'), null);
	assert.equal(calls.length, 3, 'a failure is not retried at once');
});

test('anything that is not a small image is refused', async () => {
	const answers = [
		() => new Response('<html>', { headers: { 'content-type': 'text/html' } }),
		() => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } }),
		() => new Response(PNG, { status: 404, headers: { 'content-type': 'image/png' } }),
		() => new Response(new Uint8Array(2_000), { headers: { 'content-type': 'image/png' } }),
		() => new Response(new Uint8Array(0), { headers: { 'content-type': 'image/png' } })
	];
	const { fetcher } = stub(answers);
	const cache = new SkinCache({ fetch: fetcher, maxBytes: 1_000 });
	for (let i = 0; i < 5; i++) {
		assert.equal(await cache.get(`https://skins.example/${i}`), null, `answer ${i}`);
	}
});

test('the cache keeps at most maxEntries images', async () => {
	const { calls, fetcher } = stub([png, png, png, png]);
	const cache = new SkinCache({ fetch: fetcher, maxEntries: 2 });
	await cache.get('https://skins.example/a');
	await cache.get('https://skins.example/b');
	await cache.get('https://skins.example/c');
	await cache.get('https://skins.example/a');
	assert.equal(calls.length, 4, 'the oldest was dropped and fetched again');
});

test('answers: the image with its type, 304 when unchanged, an empty picture when there is none', async () => {
	const { fetcher } = stub([png]);
	const image = await new SkinCache({ fetch: fetcher }).get('https://skins.example/a');
	const ask = (headers = {}) => new Request('http://localhost/heads/x/64', { headers });
	const ok = imageResponse(image, ask());
	assert.equal(ok.headers.get('content-type'), 'image/png');
	assert.match(ok.headers.get('cache-control')!, /^public/);
	assert.deepEqual(new Uint8Array(await ok.arrayBuffer()), PNG);
	assert.equal(imageResponse(image, ask({ 'if-none-match': image!.etag })).status, 304);
	const none = imageResponse(null, ask());
	assert.equal(none.status, 200, 'not a broken picture: the plain tile shows, also without scripts');
	assert.equal(none.headers.get('content-type'), 'image/png');
	assert.equal((await sharp(Buffer.from(await none.clone().arrayBuffer())).ensureAlpha().raw().toBuffer())[3], 0, 'nothing to see in it: the tile behind it shows');
	assert.match(imageResponse(image, ask(), false).headers.get('cache-control')!, /^private/, 'what only logged-in people see is not for shared caches');
});
