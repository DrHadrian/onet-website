/**
 * Push messages to the staff app through Firebase (HTTP v1). They only say what happened and how many
 * applications wait; names and answers stay here and are loaded by the app itself.
 */
import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export type PushResult = 'sent' | 'gone' | 'failed';
export interface Push { send(token: string, data: Record<string, string>): Promise<PushResult> }

interface Account { project_id: string; client_email: string; private_key: string; token_uri?: string }
const b64 = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');

export class Firebase implements Push {
	private readonly path: string;
	private account: Account | null = null;
	private token = { value: '', until: 0 };
	constructor(path: string) { this.path = path; }

	private async load(): Promise<Account> {
		if (this.account === null) {
			const a = JSON.parse(await readFile(this.path, 'utf8')) as Account;
			if (!a.project_id || !a.client_email || !a.private_key) throw new Error('FIREBASE_CREDENTIALS is not a service account file');
			this.account = a;
		}
		return this.account;
	}

	async project(): Promise<string> { return (await this.load()).project_id; }

	private async access(now: number): Promise<string> {
		if (this.token.until > now) return this.token.value;
		const a = await this.load();
		const uri = a.token_uri ?? 'https://oauth2.googleapis.com/token';
		const at = Math.floor(now / 1000);
		const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: uri, iat: at, exp: at + 3600 })}`;
		const assertion = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(a.private_key, 'base64url')}`;
		const response = await fetch(uri, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(10_000) });
		if (!response.ok) throw new Error(`Google refused the Firebase account (${response.status})`);
		const body = await response.json() as { access_token: string; expires_in: number };
		this.token = { value: body.access_token, until: now + (body.expires_in - 120) * 1000 };
		return body.access_token;
	}

	async send(token: string, data: Record<string, string>): Promise<PushResult> {
		const access = await this.access(Date.now());
		const response = await fetch(`https://fcm.googleapis.com/v1/projects/${(await this.load()).project_id}/messages:send`, {
			method: 'POST', headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
			body: JSON.stringify({ message: { token, data, android: { priority: 'HIGH', ttl: '86400s' } } }), signal: AbortSignal.timeout(10_000)
		});
		if (response.ok) { await response.body?.cancel(); return 'sent'; }
		const text = await response.text();
		if (response.status === 404 || /UNREGISTERED/.test(text)) return 'gone';
		console.error(`Push refused (${response.status}): ${text.slice(0, 200)}`);
		return 'failed';
	}
}
