/**
 * Every text of the website: a pair per key, English first, then German ("du", as in the o-plugins).
 * Each area has a file of its own here; the names of its keys start with its own words.
 */
import type { Lang } from '../lang.ts';
import { account } from './account.ts';
import { frame } from './frame.ts';
import { stats } from './stats.ts';

export const files = { account, frame, stats };
const texts = { ...account, ...frame, ...stats } satisfies Record<string, readonly [string, string]>;

export type TextKey = keyof typeof texts;
export const keys = Object.keys(texts) as TextKey[];

/** The text for a key with its {placeholders} filled in. */
export function t(lang: Lang, key: TextKey, values: Record<string, string | number> = {}): string {
	return texts[key][lang === 'de' ? 1 : 0].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`));
}
