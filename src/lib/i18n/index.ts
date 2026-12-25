/**
 * Every text of the website: a pair per key, English first, then German ("du", as in the o-plugins).
 * Each area has a file of its own here; the names of its keys start with its own words.
 */
import type { Lang } from '../lang.ts';
import { account } from './account.ts';
import { applications } from './applications.ts';
import { content } from './content.ts';
import { frame } from './frame.ts';
import { players } from './players.ts';
import { staff } from './staff.ts';
import { stats } from './stats.ts';

export const files = { account, applications, content, frame, players, staff, stats };
const texts = { ...account, ...applications, ...content, ...frame, ...players, ...staff, ...stats } satisfies Record<string, readonly [string, string]>;

export type TextKey = keyof typeof texts;
export const keys = Object.keys(texts) as TextKey[];

/** The text for a key with its {placeholders} filled in. */
export function t(lang: Lang, key: TextKey, values: Record<string, string | number> = {}): string {
	return texts[key][lang === 'de' ? 1 : 0].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`));
}

/** What went wrong, for a refusal of the server. A code without a text of its own means: it isn't possible any more. */
export function refusedText(lang: Lang, code: unknown): string {
	const key = `refused.${String(code)}`;
	return t(lang, key in texts ? key as TextKey : 'refused.conflict');
}
