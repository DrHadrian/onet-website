/** Made-up stats of 152 players, sent to the website like the oStats plugin does. */
import { readFileSync } from 'node:fs';
import type { Doc, Plugin } from './plugin.ts';

interface Player extends Record<string, unknown> { uuid: string; name: string }
const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(`./demo-stats/${name}.json`, import.meta.url), 'utf8')) as T;

const catalog = read<Record<string, unknown> & { settings: { key: string; default: string }[] }>('catalog');
const players = read<Player[]>('players');
/** The one whose account is connected in the game. */
export const STAR = { uuid: players[0].uuid, name: players[0].name };

const settings = Object.fromEntries(catalog.settings.map((s) => [s.key, s.default]));
const account = (): Doc => ({ kind: 'account', id: STAR.uuid, doc: { ...STAR, settings: { ...settings } } });

export const documents = (): Doc[] => [
	{ kind: 'catalog', id: 'main', doc: catalog },
	{ kind: 'community', id: 'main', doc: { version: 1, goals: read('community') } },
	...Object.entries(read<Record<string, unknown>>('leaderboards')).map(([stat, periods]): Doc => ({ kind: 'board', id: stat, doc: { version: 1, stat, periods } })),
	...players.map((p): Doc => ({ kind: 'player', id: p.uuid, doc: p })),
	account()
];

/** Applies what was changed on the website, as the game server does every few seconds. */
export async function play(plugin: Plugin): Promise<void> {
	let unlinked = false;
	const changes = await plugin.poll(({ uuid, type, setting, value }) => {
		if (uuid !== STAR.uuid) return 'rejected';
		if (type === 'unlink') unlinked = true;
		else settings[setting!] = value!;
		return 'applied';
	});
	if (changes.length > 0) await plugin.update(unlinked ? [] : [account()], unlinked ? [`account:${STAR.uuid}`] : []);
}
