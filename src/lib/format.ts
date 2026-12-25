/** Numbers and dates in the reader's language. Dates always name the time zone they are shown in. */
import { locale, type Lang } from './lang.ts';

/** Without decimals; they are cut off, not rounded, as in the game. */
export const integer = (value: number, lang: Lang): string => new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 0 }).format(Math.trunc(value));
/** At most two decimals. */
export const decimal = (value: number, lang: Lang): string => new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 2 }).format(value);
export const percent = (ratio: number, lang: Lang): string => new Intl.NumberFormat(locale(lang), { style: 'percent', maximumFractionDigits: 0 }).format(ratio);
/** "2 Mar 2026", "02.03.2026" */
export const day = (at: number, lang: Lang, timeZone: string): string => new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium', timeZone }).format(at);
export const moment = (at: number, lang: Lang, timeZone: string): string => new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(at);
/** "2 March 2026", "2. März 2026", for sentences. */
export const longDay = (at: number, lang: Lang, timeZone: string): string => new Intl.DateTimeFormat(locale(lang), { dateStyle: 'long', timeZone }).format(at);
/** "1 March 2027 at 18:00", for sentences. */
export const longMoment = (at: number, lang: Lang, timeZone: string): string => new Intl.DateTimeFormat(locale(lang), { dateStyle: 'long', timeStyle: 'short', timeZone }).format(at);
/** A date without a time, as a date field gives it (2027-01-31). It is the same day everywhere. */
export const plainDate = (value: string, lang: Lang): string => day(Date.parse(`${value}T00:00:00Z`), lang, 'UTC');

/** The time today, else the day: enough for a list. */
export function shortTime(at: number, now: number, lang: Lang, timeZone: string): string {
	const dayOf = (x: number) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(x);
	return new Intl.DateTimeFormat(locale(lang), dayOf(at) === dayOf(now) ? { timeStyle: 'short', timeZone } : { day: 'numeric', month: 'short', timeZone }).format(at);
}
