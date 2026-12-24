/** The settings only applications have. */
import type { Env } from '../core/config.ts';

export interface ApplyConfig {
	/** An invite to our Discord server. */
	invite: string | null;
	/** Shared with oNetwork's whitelist module on the proxy. Null: the list is off. */
	networkToken: string | null;
	/** Phone notifications: the service account file, and the values the app itself needs. */
	firebase: { credentials: string; apiKey: string; appId: string; senderId: string } | null;
	/** Where staff download the app. */
	appUrl: string | null;
	/** versionCode of the newest app, so older ones offer the update. */
	appVersion: number;
}

export function readApplyConfig(env: Env): ApplyConfig {
	const credentials = env.get('FIREBASE_CREDENTIALS');
	const needed = (name: string) => env.need(name, 'FIREBASE_CREDENTIALS');
	const version = env.get('APP_VERSION') ?? '0';
	if (!/^\d{1,9}$/.test(version)) throw new Error('APP_VERSION must be a whole number, the versionCode of the newest app');
	return {
		invite: env.link('DISCORD_INVITE'), networkToken: env.secret('NETWORK_TOKEN'), appUrl: env.link('APP_URL'), appVersion: Number(version),
		firebase: credentials === null ? null : { credentials, apiKey: needed('FIREBASE_API_KEY'), appId: needed('FIREBASE_APP_ID'), senderId: needed('FIREBASE_SENDER_ID') }
	};
}
