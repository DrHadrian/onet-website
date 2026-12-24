/**
 * The HTTP side of what the oStats plugin calls (`/api/server/publish` and `/api/server/poll`): size limit, signature,
 * replay protection, JSON, and a signed answer. Works on plain Request and Response.
 */
import { RateLimit } from '../core/ratelimit.ts';
import { poll, publish, type Answer } from './ingest.ts';
import { checkRequest, MAX_SKEW, responseSignature, type Keys } from './signing.ts';
import type { Store } from './store.ts';

/** Largest request accepted (the plugin sends at most about 400 kB). */
const MAX_BODY = 1_048_576;
const TOO_LARGE: Answer = { status: 413, body: { error: 'request too large' } };

export const ENDPOINTS = ['publish', 'poll'] as const;
export type Endpoint = (typeof ENDPOINTS)[number];

export class Door {
	private readonly store: Store;
	private readonly keys: Keys;
	private readonly refused = new RateLimit(30, 60_000);
	constructor(store: Store, keys: Keys) { this.store = store; this.keys = keys; }

	/** `client` is only asked for when a request is refused: the server may come past the proxy, without the header that names it. */
	async serve(endpoint: Endpoint, request: Request, client: () => string, now: number): Promise<Response> {
		const { nonce, answer } = await this.answer(endpoint, request, client, now);
		const body = new TextEncoder().encode(JSON.stringify(answer.body));
		return new Response(body, {
			status: answer.status,
			headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-ostats-signature': responseSignature(this.keys, nonce, answer.status, body) }
		});
	}

	private async answer(endpoint: Endpoint, request: Request, client: () => string, now: number): Promise<{ nonce: string; answer: Answer }> {
		if (!(Number(request.headers.get('content-length') ?? '0') <= MAX_BODY)) return { nonce: '', answer: TOO_LARGE };
		// Reading fails when the body is larger than the Node server allows.
		const body = await request.arrayBuffer().then((b) => new Uint8Array(b), () => null);
		if (body === null || body.length > MAX_BODY) return { nonce: '', answer: TOO_LARGE };
		const checked = checkRequest(this.keys, endpoint, request.headers, body, now);
		const { nonce } = checked;
		if (!checked.ok) {
			const many = !this.refused.hit(client(), now);
			return { nonce, answer: many ? { status: 429, body: { error: 'too many refused requests' } } : { status: 401, body: { error: checked.reason } } };
		}
		try {
			if (!await this.store.useNonce(this.store.core.db, nonce, now + 2 * MAX_SKEW)) return { nonce, answer: { status: 401, body: { error: 'this request was sent before (replay)' } } };
			const json = parse(body);
			if (json === undefined) return { nonce, answer: { status: 400, body: { error: 'the body is not JSON' } } };
			return { nonce, answer: await (endpoint === 'publish' ? publish : poll)(this.store, json, now) };
		} catch (error) {
			console.error(`oStats could not ${endpoint}:`, error);
			return { nonce, answer: { status: 500, body: { error: 'the website could not store this, see its log' } } };
		}
	}
}

function parse(body: Uint8Array): unknown {
	try {
		return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
	} catch {
		return undefined;
	}
}
