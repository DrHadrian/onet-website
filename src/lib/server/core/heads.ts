/**
 * Player heads and skins, served from this site: the website fetches them from the skin service
 * (HEAD_URL, BODY_URL) and keeps them in memory, so visitors' browsers never contact that service
 * (their address stays with this site, and blockers can't hide the heads).
 *
 * Only players this site shows are fetched (`Site.showsHead`), only in a few sizes, and each image at most every few hours: nobody can make the site fetch arbitrary addresses
 * or many images.
 */
import { createHash } from 'node:crypto';

/** A UUID as the plugin sends it (lower case, with dashes); anything else is refused. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The head sizes that are fetched; other requested sizes use the next larger one. */
export const HEAD_SIZES = [32, 48, 64, 96, 128, 192, 256] as const;

const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

export function parseUuid(value: string): string | null {
	const uuid = value.toLowerCase();
	return UUID.test(uuid) ? uuid : null;
}

/** The fetched size for a requested one, or null for nonsense. */
export function headSize(value: string): number | null {
	if (!/^\d{1,4}$/.test(value)) return null;
	const wanted = Number(value);
	if (wanted < 1) return null;
	return HEAD_SIZES.find((size) => size >= wanted) ?? HEAD_SIZES[HEAD_SIZES.length - 1];
}

/** Fills a HEAD_URL / BODY_URL template with a checked UUID and size. */
export function upstreamUrl(template: string, uuid: string, size?: number): string {
	return template.replaceAll('{uuid}', uuid).replaceAll('{size}', String(size ?? ''));
}

export interface Image {
	body: Uint8Array<ArrayBuffer>;
	type: string;
	etag: string;
}

interface Entry {
	image: Image | null;
	/** When to ask the skin service again. */
	expires: number;
}

export interface SkinCacheOptions {
	fetch?: typeof fetch;
	now?: () => number;
	/** How long a fetched image is used before it is fetched again (a changed skin shows up after that). */
	ttl?: number;
	/** How long to wait after the skin service failed before asking again. */
	retry?: number;
	maxEntries?: number;
	maxBytes?: number;
	timeout?: number;
}

export class SkinCache {
	private readonly entries = new Map<string, Entry>();
	private readonly pending = new Map<string, Promise<Image | null>>();
	private readonly fetcher: typeof fetch;
	private readonly now: () => number;
	private readonly ttl: number;
	private readonly retry: number;
	private readonly maxEntries: number;
	private readonly maxBytes: number;
	private readonly timeout: number;

	constructor(options: SkinCacheOptions = {}) {
		this.fetcher = options.fetch ?? fetch;
		this.now = options.now ?? Date.now;
		this.ttl = options.ttl ?? 6 * 3_600_000;
		this.retry = options.retry ?? 5 * 60_000;
		this.maxEntries = options.maxEntries ?? 3_000;
		this.maxBytes = options.maxBytes ?? 512 * 1024;
		this.timeout = options.timeout ?? 8_000;
	}

	/**
	 * The image at `url`: from memory while it is fresh, else fetched. When the service fails, the last
	 * image is kept (if there is one); null when there is none.
	 */
	async get(url: string): Promise<Image | null> {
		const entry = this.entries.get(url);
		const now = this.now();
		if (entry !== undefined && entry.expires > now) {
			this.touch(url, entry);
			return entry.image;
		}
		let running = this.pending.get(url);
		if (running === undefined) {
			running = this.refresh(url, entry?.image ?? null).finally(() => this.pending.delete(url));
			this.pending.set(url, running);
		}
		return running;
	}

	private async refresh(url: string, previous: Image | null): Promise<Image | null> {
		const fetched = await this.download(url);
		const image = fetched ?? previous;
		this.touch(url, { image, expires: this.now() + (fetched !== null ? this.ttl : this.retry) });
		return image;
	}

	/** Most recently used last; the oldest go when there are too many. */
	private touch(url: string, entry: Entry): void {
		this.entries.delete(url);
		this.entries.set(url, entry);
		while (this.entries.size > this.maxEntries) {
			const oldest = this.entries.keys().next().value;
			if (oldest === undefined) break;
			this.entries.delete(oldest);
		}
	}

	private async download(url: string): Promise<Image | null> {
		try {
			const response = await this.fetcher(url, {
				headers: { accept: 'image/png,image/*;q=0.8', 'user-agent': 'o-net website' },
				redirect: 'follow',
				signal: AbortSignal.timeout(this.timeout)
			});
			const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
			if (!response.ok || !TYPES.has(type)) {
				await response.body?.cancel();
				return null;
			}
			const length = Number(response.headers.get('content-length') ?? '0');
			if (length > this.maxBytes) {
				await response.body?.cancel();
				return null;
			}
			const body = await this.read(response);
			if (body === null || body.length === 0) return null;
			return { body, type, etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"` };
		} catch {
			return null;
		}
	}

	/** The body, or null when it is larger than allowed. */
	private async read(response: Response): Promise<Uint8Array<ArrayBuffer> | null> {
		if (response.body === null) return null;
		const reader = response.body.getReader();
		const chunks: Uint8Array[] = [];
		let size = 0;
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.length;
			if (size > this.maxBytes) {
				await reader.cancel();
				return null;
			}
			chunks.push(value);
		}
		const body = new Uint8Array(size);
		let offset = 0;
		for (const chunk of chunks) {
			body.set(chunk, offset);
			offset += chunk.length;
		}
		return body;
	}
}

/** An empty picture: the plain tile behind it shows, with or without scripts. The same for "no such player" and "not yours to see". */
const EMPTY = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQI12NgYGBgAAAABQABXvMqOgAAAABJRU5ErkJggg==', 'base64');

/** The answer for a head or skin: the image, 304 when it's unchanged, or the empty picture. `shared` false: seen only when logged in. */
export function imageResponse(image: Image | null, request: Request, shared = true): Response {
	const who = shared ? 'public' : 'private';
	if (image === null) return new Response(new Uint8Array(EMPTY), { headers: { 'content-type': 'image/png', 'cache-control': `${who}, max-age=300` } });
	const headers = { 'content-type': image.type, 'cache-control': `${who}, max-age=21600`, etag: image.etag, 'x-content-type-options': 'nosniff' };
	if (request.headers.get('if-none-match') === image.etag) return new Response(null, { status: 304, headers });
	return new Response(image.body, { status: 200, headers });
}

/** The one cache of this website process. */
export const skins = new SkinCache();
