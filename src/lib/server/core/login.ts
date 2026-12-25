/** The Discord login in two steps. State, secret and where to go afterwards stay in a short-lived cookie only this browser has. */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { localPath } from './requests.ts';

export const LOGIN = 'onet_login';
export const LOGIN_SECONDS = 600;
export const CALLBACK = '/auth/callback';
interface Started { state: string; verifier: string; next: string }

export function start(next: string): { cookie: string; state: string; challenge: string } {
	const started: Started = { state: randomBytes(24).toString('base64url'), verifier: randomBytes(48).toString('base64url'), next: localPath(next) };
	return { cookie: JSON.stringify(started), state: started.state, challenge: createHash('sha256').update(started.verifier).digest('base64url') };
}

/** What Discord's answer is worth: a code to use, or why there is none. */
export function finish(cookie: string | undefined, answer: URLSearchParams): { ok: true; code: string; verifier: string; next: string } | { ok: false; error: 'failed' | 'cancelled'; next: string } {
	let started: Partial<Record<keyof Started, unknown>> = {};
	try { started = JSON.parse(cookie ?? '{}') as typeof started; } catch { /* treated as missing */ }
	const next = localPath(started.next);
	const [state, code] = [answer.get('state') ?? '', answer.get('code') ?? ''];
	if (typeof started.state !== 'string' || typeof started.verifier !== 'string' || !same(started.state, state)) return { ok: false, error: 'failed', next };
	if (answer.get('error') === 'access_denied') return { ok: false, error: 'cancelled', next };
	if (code === '' || code.length > 512) return { ok: false, error: 'failed', next };
	return { ok: true, code, verifier: started.verifier, next };
}

const same = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
