/**
 * Pretends to be the oStats plugin, for tests and the demo. It builds, signs and splits its requests the way the plugin's
 * Requests.java, Signer.java and HttpTransport.java do, on its own: nothing here uses the website's code.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';

/** Characters of documents per request (WebPublisher.MAX_REQUEST). */
const MAX_REQUEST = 400_000;
const VERSION = '1.1.0';

export interface Doc { kind: 'catalog' | 'community' | 'board' | 'player' | 'account'; id: string; doc: Record<string, unknown> }
export interface Reply { status: number; body: Record<string, unknown> }
export interface PolledChange { id: number; uuid: string; type: string; setting?: string; value?: string }
type Send = (request: Request) => Promise<Response>;

export const newNonce = (): string => randomBytes(16).toString('hex');
const sha256 = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');
/** A string is sent as it is. */
const bytes = (body: unknown): Buffer => Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');

export class Plugin {
	sync = newNonce();
	private readonly base: string;
	private readonly secret: string;
	private readonly send: Send;
	private readonly now: () => number;
	private acks: { id: number; result: 'applied' | 'rejected' }[] = [];

	constructor(base: string, secret: string, send: Send = fetch, now: () => number = Date.now) {
		this.base = base;
		this.secret = secret;
		this.send = send;
		this.now = now;
	}

	private sign(use: 'request' | 'response' | 'link', text: string): Buffer {
		const key = createHmac('sha256', this.secret).update(`ostats-${use}-v1`).digest();
		return createHmac('sha256', key).update(text).digest();
	}

	/** Signer.request and HttpTransport.post. There is no Origin and no cookie. */
	request(endpoint: string, body: unknown, { at = this.now(), nonce = newNonce(), signedFor = endpoint } = {}): Request {
		const data = bytes(body);
		return new Request(`${this.base}/api/server/${endpoint}`, {
			method: 'POST', body: new Uint8Array(data), redirect: 'manual',
			headers: {
				'Content-Type': 'application/json', 'User-Agent': `oStats/${VERSION}`, 'X-OStats-Timestamp': String(at), 'X-OStats-Nonce': nonce,
				'X-OStats-Signature': this.sign('request', `ostats-v1\n${signedFor}\n${at}\n${nonce}\n${sha256(data)}`).toString('hex')
			}
		});
	}

	/** HttpTransport.check: an answer without the website's signature counts as no answer. */
	async post(endpoint: string, body: unknown): Promise<Reply> {
		const nonce = newNonce();
		const response = await this.send(this.request(endpoint, body, { nonce }));
		const data = new Uint8Array(await response.arrayBuffer());
		if (response.headers.get('X-OStats-Signature') !== this.sign('response', `${nonce}\n${response.status}\n${sha256(data)}`).toString('hex')) {
			throw new Error(`the answer (HTTP ${response.status}) isn't signed by the website: ${new TextDecoder().decode(data).slice(0, 200)}`);
		}
		return { status: response.status, body: JSON.parse(new TextDecoder().decode(data)) as Record<string, unknown> };
	}

	/** Requests.build: as many requests as the documents need, with their phases. */
	bodies(sync: string, full: boolean, puts: Doc[], keeps: string[] = [], removes: string[] = []): string[] {
		const chunks = [{ put: [] as string[], keep: [] as string[], remove: [] as string[], size: 0 }];
		const add = (list: 'put' | 'keep' | 'remove', entry: string) => {
			let chunk = chunks[chunks.length - 1];
			if (chunk.size > 0 && chunk.size + entry.length > MAX_REQUEST) chunks.push(chunk = { put: [], keep: [], remove: [], size: 0 });
			chunk[list].push(entry);
			chunk.size += entry.length + 1;
		};
		for (const { kind, id, doc } of puts) add('put', JSON.stringify({ kind, id, doc }));
		for (const key of keeps) add('keep', JSON.stringify(key));
		for (const key of removes) add('remove', JSON.stringify(key));
		return chunks.map((chunk, i) => {
			const phase = !full ? 'update' : chunks.length === 1 ? 'full' : i === 0 ? 'full-start' : i === chunks.length - 1 ? 'full-end' : 'full-part';
			return `{"protocol":1,"sync":"${sync}","phase":"${phase}","plugin":"${VERSION}","put":[${chunk.put.join(',')}],"keep":[${chunk.keep.join(',')}],"remove":[${chunk.remove.join(',')}]}`;
		});
	}

	private async all(requests: string[]): Promise<void> {
		for (const body of requests) {
			const reply = await this.post('publish', body);
			if (reply.status !== 200) throw new Error(`the website answered HTTP ${reply.status}: ${JSON.stringify(reply.body)}`);
		}
	}

	/** Everything; what is neither sent nor kept is gone afterwards. */
	async full(puts: Doc[], keeps: string[] = []): Promise<void> {
		this.sync = newNonce();
		await this.all(this.bodies(this.sync, true, puts, keeps));
	}
	async update(puts: Doc[], removes: string[] = []): Promise<void> { await this.all(this.bodies(this.sync, false, puts, [], removes)); }

	/** SettingsInbox: confirms what `answer` decided about the last changes, and asks for new ones. */
	async poll(answer: (change: PolledChange) => 'applied' | 'rejected' | null = () => null): Promise<PolledChange[]> {
		const reply = await this.post('poll', { protocol: 1, ack: this.acks });
		if (reply.status !== 200) throw new Error(`the website answered HTTP ${reply.status}: ${JSON.stringify(reply.body)}`);
		const changes = reply.body.changes as PolledChange[];
		this.acks = changes.flatMap((change) => { const result = answer(change); return result === null ? [] : [{ id: change.id, result }]; });
		return changes;
	}

	/** Signer.linkToken: what `/profile link` puts behind `/login#t=`. */
	link(player: { uuid: string; name: string }, { at = this.now(), minutes = 5, nonce = newNonce() } = {}): string {
		const payload = Buffer.from(JSON.stringify({ u: player.uuid, n: player.name, i: at, e: at + minutes * 60_000, k: nonce })).toString('base64url');
		return `${payload}.${this.sign('link', payload).toString('base64url')}`;
	}
}
