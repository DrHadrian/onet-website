/**
 * What the oStats plugin and the website prove to each other with the shared secret (HMAC-SHA256). Exactly
 * the same as the plugin's Signer (de.drhadrian.oStats.web.Signer); both sides are tested against
 * the same reference values.
 *
 * - Requests from the plugin: `ostats-v1\n<endpoint>\n<timestamp>\n<nonce>\n<sha256 of body>`.
 * - Answers to the plugin: `<request nonce>\n<status>\n<sha256 of body>`.
 * - Links from `/profile link`: `<base64url payload>.<base64url signature>`, payload
 *   `{"u":uuid,"n":name,"i":issued,"e":expires,"k":nonce}`.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { parseUuid } from '../core/heads.ts';

const PROTOCOL = 'ostats-v1';
/** How far the plugin's clock may be off (milliseconds). */
export const MAX_SKEW = 5 * 60_000;

const NONCE = /^[0-9a-f]{32}$/;
const SIGNATURE = /^[0-9a-f]{64}$/;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && parseUuid(value) === value;
/** Player names: Java and Bedrock (Floodgate) names; shown escaped, so only control characters are refused. */
export const NAME = /^[^\u0000-\u001f\u007f]{1,32}$/u;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export interface Keys {
	request: Buffer;
	response: Buffer;
	link: Buffer;
}

export function keys(secret: string): Keys {
	const derive = (label: string) => createHmac('sha256', Buffer.from(secret, 'utf8')).update(label, 'utf8').digest();
	return {
		request: derive('ostats-request-v1'),
		response: derive('ostats-response-v1'),
		link: derive('ostats-link-v1')
	};
}

function sha256(data: Uint8Array): string {
	return createHash('sha256').update(data).digest('hex');
}

function hmacHex(key: Buffer, text: string): string {
	return createHmac('sha256', key).update(text, 'utf8').digest('hex');
}

function sameText(a: string, b: string): boolean {
	const left = Buffer.from(a, 'utf8');
	const right = Buffer.from(b, 'utf8');
	return left.length === right.length && timingSafeEqual(left, right);
}

/** The signature the plugin puts on a request. */
export function requestSignature(k: Keys, endpoint: string, timestamp: number, nonce: string, body: Uint8Array): string {
	return hmacHex(k.request, `${PROTOCOL}\n${endpoint}\n${timestamp}\n${nonce}\n${sha256(body)}`);
}

export type RequestCheck = { ok: true; nonce: string } | { ok: false; reason: string; nonce: string };

/**
 * Checks a request's headers and signature. The nonce still has to be checked for reuse (with the
 * storage) by the caller, after this succeeded.
 */
export function checkRequest(k: Keys, endpoint: string, headers: Headers, body: Uint8Array, now: number): RequestCheck {
	const timestampText = headers.get('x-ostats-timestamp') ?? '';
	const nonce = headers.get('x-ostats-nonce') ?? '';
	const signature = headers.get('x-ostats-signature') ?? '';
	if (!NONCE.test(nonce)) {
		return { ok: false, reason: 'missing or invalid nonce', nonce: '' };
	}
	if (!/^\d{1,16}$/.test(timestampText) || !SIGNATURE.test(signature)) {
		return { ok: false, reason: 'missing or invalid signature', nonce };
	}
	const timestamp = Number(timestampText);
	if (Math.abs(now - timestamp) > MAX_SKEW) {
		return { ok: false, reason: 'timestamp too far off (check both clocks)', nonce };
	}
	if (!sameText(requestSignature(k, endpoint, timestamp, nonce, body), signature)) {
		return { ok: false, reason: 'wrong signature', nonce };
	}
	return { ok: true, nonce };
}

/** The signature on an answer to the request with `nonce`. */
export function responseSignature(k: Keys, nonce: string, status: number, body: Uint8Array): string {
	return hmacHex(k.response, `${nonce}\n${status}\n${sha256(body)}`);
}

export interface LinkToken {
	uuid: string;
	name: string;
	issued: number;
	expires: number;
	nonce: string;
}

/** The token's content when its signature is right and it is well-formed (expiry and reuse are checked by the caller). */
export function readLinkToken(k: Keys, token: string): LinkToken | null {
	if (token.length > 1024) {
		return null;
	}
	const dot = token.indexOf('.');
	if (dot <= 0 || dot !== token.lastIndexOf('.')) {
		return null;
	}
	const payload = token.slice(0, dot);
	const signature = token.slice(dot + 1);
	if (!BASE64URL.test(payload) || !BASE64URL.test(signature)) {
		return null;
	}
	const expected = createHmac('sha256', k.link).update(payload, 'ascii').digest('base64url');
	if (!sameText(expected, signature)) {
		return null;
	}
	let data: unknown;
	try {
		data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
	} catch {
		return null;
	}
	if (typeof data !== 'object' || data === null) {
		return null;
	}
	const { u, n, i, e, k: nonce } = data as Record<string, unknown>;
	if (!isUuid(u) || typeof n !== 'string' || !NAME.test(n) || typeof nonce !== 'string' || !NONCE.test(nonce)
		|| typeof i !== 'number' || typeof e !== 'number' || !Number.isSafeInteger(i) || !Number.isSafeInteger(e)) {
		return null;
	}
	return { uuid: u, name: n, issued: i, expires: e, nonce };
}
