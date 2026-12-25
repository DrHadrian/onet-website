import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Plugin } from '../scripts/plugin.ts';
import { checkRequest, keys, readLinkToken, requestSignature, responseSignature } from '../src/lib/server/stats/signing.ts';

// The same reference values as the plugin's SignerTest (computed with Python's hmac module).
const SECRET = 'test-secret-0123456789-abcdefghijklmnop';
const NONCE = '00112233445566778899aabbccddeeff';
const TIME = 1_793_188_800_000;
const TOKEN = 'eyJ1IjoiNmYxZDJhNGUtOGE0Yi00YzFlLTlkNTUtMGI2YThmMWUyYzNkIiwibiI6IlN0ZXZlIiwiaSI6MTc5MzE4ODgwMDAwMCwiZSI6MTc5MzE4OTEwMDAwMCwiayI6'
	+ 'IjAwMTEyMjMzNDQ1NTY2Nzc4ODk5YWFiYmNjZGRlZWZmIn0.IMf6ZNjtjGVkqOD2oPICWKkj0YdCBlNY8zzLFRz3pi0';
const k = keys(SECRET);
const bytes = (text: string) => new TextEncoder().encode(text);

test('request signature matches the plugin', () => {
	assert.equal(requestSignature(k, 'publish', TIME, NONCE, bytes('{"protocol":1}')),
		'1b60e850d3a6e589220e9e7dff6a20da17547dddc19ec0eaa8fe3d6a757db639');
});

test('response signature matches the plugin', () => {
	assert.equal(responseSignature(k, NONCE, 200, bytes('{"ok":true}')),
		'44b1c8eae9ddffc2e1523dd6be32d0d22ed8398ff4b44d1ecbb62c5c2194fdc3');
});

test('link token from the plugin is read', () => {
	assert.deepEqual(readLinkToken(k, TOKEN), {
		uuid: '6f1d2a4e-8a4b-4c1e-9d55-0b6a8f1e2c3d', name: 'Steve', issued: TIME, expires: TIME + 300_000, nonce: NONCE
	});
});

test('changed or foreign link tokens are refused', () => {
	assert.equal(readLinkToken(keys(SECRET + 'x'), TOKEN), null, 'another secret');
	const [payload, signature] = TOKEN.split('.');
	const other = Buffer.from(Buffer.from(payload, 'base64url').toString('utf8').replace('Steve', 'Alex_')).toString('base64url');
	assert.equal(readLinkToken(k, `${other}.${signature}`), null, 'a changed payload');
	assert.equal(readLinkToken(k, `${payload}.${signature}x`), null);
	assert.equal(readLinkToken(k, `${payload}`), null);
	assert.equal(readLinkToken(k, `${payload}.${signature}.x`), null);
	assert.equal(readLinkToken(k, ''), null);
	assert.equal(readLinkToken(k, 'a'.repeat(2000)), null);
	// Well signed, but not a valid payload.
	const bad = Buffer.from('{"u":"x","n":"Steve","i":1,"e":2,"k":"00"}').toString('base64url');
	const sig = createHmac('sha256', k.link).update(bad, 'ascii').digest('base64url');
	assert.equal(readLinkToken(k, `${bad}.${sig}`), null);
});

function headers(timestamp: number, nonce: string, signature: string): Headers {
	return new Headers({ 'x-ostats-timestamp': String(timestamp), 'x-ostats-nonce': nonce, 'x-ostats-signature': signature });
}

test('requests are checked: signature, endpoint, body and time', () => {
	const body = bytes('{"protocol":1}');
	const good = requestSignature(k, 'publish', TIME, NONCE, body);
	assert.deepEqual(checkRequest(k, 'publish', headers(TIME, NONCE, good), body, TIME + 1000), { ok: true, nonce: NONCE });
	assert.equal(checkRequest(k, 'poll', headers(TIME, NONCE, good), body, TIME).ok, false, 'signed for another endpoint');
	assert.equal(checkRequest(k, 'publish', headers(TIME, NONCE, good), bytes('{"protocol":2}'), TIME).ok, false, 'another body');
	assert.equal(checkRequest(k, 'publish', headers(TIME, NONCE, good), body, TIME + 6 * 60_000).ok, false, 'too old');
	assert.equal(checkRequest(k, 'publish', headers(TIME, NONCE, good), body, TIME - 6 * 60_000).ok, false, 'from the future');
	assert.equal(checkRequest(k, 'publish', headers(TIME, 'xyz', good), body, TIME).ok, false);
	assert.equal(checkRequest(k, 'publish', headers(TIME, NONCE, good.toUpperCase()), body, TIME).ok, false);
	assert.equal(checkRequest(k, 'publish', new Headers(), body, TIME).ok, false);
});

test('the pretend plugin of these tests signs exactly like the real one', () => {
	const plugin = new Plugin('http://localhost', SECRET, fetch, () => TIME);
	assert.equal(plugin.request('publish', '{"protocol":1}', { nonce: NONCE }).headers.get('x-ostats-signature'), '1b60e850d3a6e589220e9e7dff6a20da17547dddc19ec0eaa8fe3d6a757db639');
	assert.equal(plugin.link({ uuid: '6f1d2a4e-8a4b-4c1e-9d55-0b6a8f1e2c3d', name: 'Steve' }, { nonce: NONCE }), TOKEN);
});
