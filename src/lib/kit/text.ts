/** The texts of the page frame. English first, then German. */
const TEXT = {
	skip: ['Skip to content', 'Zum Inhalt'],
	menu: ['Menu', 'Menü'],
	main: ['Main', 'Hauptmenü'],
	home: ['Start page', 'Startseite'],
	display: ['Display', 'Anzeige'],
	language: ['Language', 'Sprache'],
	mode: ['Colours', 'Farben'],
	system: ['Like my device', 'Wie mein Gerät'],
	light: ['Light', 'Hell'],
	dark: ['Dark', 'Dunkel'],
	save: ['Save', 'Speichern'],
	more: ['More', 'Mehr'],
	notOfficial: [
		'Not an official Minecraft service. Not approved by or associated with Mojang or Microsoft.',
		'Kein offizieller Minecraft-Dienst. Nicht von Mojang oder Microsoft genehmigt oder mit ihnen verbunden.'
	]
} as const;

export type KitLang = 'en' | 'de';
export type KitText = keyof typeof TEXT;
export const kitTexts = TEXT;
export const kitText = (lang: KitLang, key: KitText): string => TEXT[key][lang === 'de' ? 1 : 0];
