/** What every request needs: where it comes from, cookies, headers, and how the visitor wants things shown. */
import type { Lang } from '../../lang.ts';

/** https comes from ORIGIN (production, behind the tunnel); without it, this is a test over http. */
export const secure = (origin: string | null): boolean => origin?.startsWith('https:') ?? false;

export function cookieOptions(origin: string | null, maxAgeSeconds: number) {
	return { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: secure(origin), maxAge: maxAgeSeconds };
}

/**
 * Whether a request that changes something comes from this site. Browsers send Origin with every POST, PUT, PATCH and
 * DELETE. With ORIGIN set it must be exactly that, scheme included; without, it must be the host the request went to.
 * A missing Origin is refused. Interfaces with their own tokens or signatures (`ownProof`) skip this and never look at cookies.
 */
export function sameSite(request: Request, configured: string | null): boolean {
	if (request.method === 'GET' || request.method === 'HEAD') return true;
	const origin = request.headers.get('origin');
	if (origin === null) return false;
	try {
		const from = new URL(origin);
		if (configured !== null) return from.origin === configured;
		return (from.protocol === 'http:' || from.protocol === 'https:') && from.host === (request.headers.get('host') ?? '');
	} catch {
		return false;
	}
}

/** The Minecraft server signs its requests, the app and the proxy send a token. None of them has our cookies or an Origin. */
/** A request's body, or null once it is larger than `max`. Counts what arrives, so a wrong or missing length header can't get around it. */
export async function readBody(request: Request, max: number): Promise<Uint8Array | null> {
	if (request.body === null) return new Uint8Array();
	if (Number(request.headers.get('content-length') ?? 0) > max) return null;
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
		size += chunk.length;
		if (size > max) return null;
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

export const ownProof = (path: string): boolean => ['/api/server/', '/api/app/', '/api/network/'].some((start) => path.startsWith(start));

/** A path on this site, for going back after a login or a setting; anything else becomes the start page. */
export function localPath(value: unknown): string {
	if (typeof value !== 'string' || !value.startsWith('/') || value.length > 500) return '/';
	try {
		const url = new URL(value, 'http://here');
		return url.origin === 'http://here' && !url.pathname.startsWith('//') ? url.pathname + url.search : '/';
	} catch {
		return '/';
	}
}

/** Sent with every answer. HSTS only for our own host: other names under the domain are not this site's to decide. */
export function headers(origin: string | null): Record<string, string> {
	return {
		'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
		'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
		'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
		...(secure(origin) ? { 'Strict-Transport-Security': 'max-age=31536000' } : {})
	};
}

// ---------------------------------------------------------------- language, colours, distances

export type Mode = 'light' | 'dark' | null;
/** How distances are written. */
export type Distances = 'km' | 'blocks';
export interface Prefs { lang: Lang; mode: Mode; unit: Distances }

interface Cookies { get(name: string): string | undefined; set(name: string, value: string, options: ReturnType<typeof cookieOptions>): void; delete(name: string, options: { path: string }): void }
const NAMES = { lang: 'onet_lang', mode: 'onet_mode', unit: 'onet_unit' } as const;

export function readPrefs(cookies: Pick<Cookies, 'get'>, acceptLanguage: string | null): Prefs {
	const lang = cookies.get(NAMES.lang);
	const mode = cookies.get(NAMES.mode);
	return {
		lang: lang === 'de' || lang === 'en' ? lang : (acceptLanguage ?? '').trim().toLowerCase().startsWith('de') ? 'de' : 'en',
		mode: mode === 'light' || mode === 'dark' ? mode : null,
		unit: cookies.get(NAMES.unit) === 'blocks' ? 'blocks' : 'km'
	};
}

/** Keeps what a settings form sent; unknown values are ignored. */
export function writePrefs(cookies: Omit<Cookies, 'get'>, form: FormData, origin: string | null): void {
	const options = cookieOptions(origin, 31_536_000);
	const lang = form.get('lang');
	const mode = form.get('mode');
	const unit = form.get('unit');
	if (lang === 'en' || lang === 'de') cookies.set(NAMES.lang, lang, options);
	if (mode === 'light' || mode === 'dark') cookies.set(NAMES.mode, mode, options);
	if (unit === 'km' || unit === 'blocks') cookies.set(NAMES.unit, unit, options);
	if (mode === 'system') cookies.delete(NAMES.mode, { path: '/' });
}
