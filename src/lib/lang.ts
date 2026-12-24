export type Lang = 'en' | 'de';
/** A text staff write: both languages, one of them may be empty. */
export interface Text { en: string; de: string }

/** The text in the reader's language, or in the other one when that is all there is. */
export const pick = (text: Text, lang: Lang): string => text[lang] || text.en || text.de;
export const locale = (lang: Lang): string => (lang === 'de' ? 'de-DE' : 'en-GB');
