/** Values written as oStats does in the game (Texts.value, Format.duration, Texts.distance), so a number reads the same in both places. */
import { decimal, integer } from '../format.ts';
import type { Lang } from '../lang.ts';
import type { Unit } from './types.ts';

const NBSP = '\u00a0';
/** As in the plugin's lang/en.yml and de.yml. */
const WORDS = {
	en: { day: 'd', hour: 'h', minute: 'm', second: 's', blocks: `${NBSP}blocks`, hearts: `${NBSP}hearts` },
	de: { day: `${NBSP}T.`, hour: `${NBSP}Std.`, minute: `${NBSP}Min.`, second: `${NBSP}Sek.`, blocks: `${NBSP}Blöcke`, hearts: `${NBSP}Herzen` }
} as const;
const STEPS = [[86_400, 'day'], [3_600, 'hour'], [60, 'minute'], [1, 'second']] as const;

/** The two largest units that aren't zero ("2h 5m"); less than a second is zero seconds. */
export function duration(ms: number, lang: Lang): string {
	let rest = Math.max(0, Math.floor(ms / 1000));
	const parts: string[] = [];
	for (const [size, unit] of STEPS) {
		const count = Math.floor(rest / size);
		rest %= size;
		if (count > 0 && parts.length < 2) parts.push(integer(count, lang) + WORDS[lang][unit]);
	}
	return parts.join(' ') || `0${WORDS[lang].second}`;
}

/** Centimetres as "350 m", "1,234.5 km" or "12,345 blocks". */
export function distance(cm: number, lang: Lang, unit: 'km' | 'blocks'): string {
	if (unit === 'blocks') return integer(cm / 100, lang) + WORDS[lang].blocks;
	return cm < 100_000 ? `${integer(cm / 100, lang)}${NBSP}m` : `${decimal(Math.round(cm / 10_000) / 10, lang)}${NBSP}km`;
}

/** Vanilla damage (tenths of half hearts) in hearts, one decimal. */
export const hearts = (value: number, lang: Lang): string => decimal(Math.round(value / 2) / 10, lang) + WORDS[lang].hearts;

export function statValue(unit: Unit, value: number, lang: Lang, distances: 'km' | 'blocks'): string {
	switch (unit) {
		case 'count': return integer(value, lang);
		case 'milliseconds': return duration(value, lang);
		case 'centimetres': return distance(value, lang, distances);
		case 'tenths-of-half-hearts': return hearts(value, lang);
	}
}

/** "minecraft.cherry_grove" as "Cherry grove". */
export function idName(id: string): string {
	const words = id.slice(id.indexOf('.') + 1).replace(/[._/]/g, ' ').trim();
	return words.charAt(0).toUpperCase() + words.slice(1);
}
