/** Numbers and dates in the reader's language. Dates always name the time zone they are shown in. */
import { locale, type Lang } from './lang.ts';

/** Without decimals; they are cut off, not rounded, as in the game. */
export const integer = (value: number, lang: Lang): string => new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 0 }).format(Math.trunc(value));
/** At most two decimals. */
export const decimal = (value: number, lang: Lang): string => new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 2 }).format(value);
export const percent = (ratio: number, lang: Lang): string => new Intl.NumberFormat(locale(lang), { style: 'percent', maximumFractionDigits: 0 }).format(ratio);
/** "2 Mar 2026", "02.03.2026" */
export const date = (at: number, lang: Lang, timeZone: string): string => new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium', timeZone }).format(at);
export const dateTime = (at: number, lang: Lang, timeZone: string): string => new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(at);
