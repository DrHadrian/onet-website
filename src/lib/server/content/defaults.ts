/** What the site says until staff change it. Only facts Adrian confirmed; what isn't known yet stays empty and isn't shown. */
import type { Part, PartId } from '../../content.ts';

const none = { en: '', de: '' };
export const DEFAULTS: { [Id in PartId]: Part<Id> } = {
	headline: {
		title: { en: 'M4U opens in 2027', de: 'M4U startet 2027' },
		body: { en: 'A survival server that stays close to vanilla, for Java Edition. Everyone applies, also if you already play with us.', de: 'Ein Survival-Server nah an Vanilla, für die Java Edition. Alle bewerben sich, auch wer schon bei uns spielt.' },
		picture: '', alt: none
	},
	open: {
		title: { en: 'M4U is open', de: 'M4U ist offen' },
		body: { en: 'A survival server that stays close to vanilla, for Java Edition. Everyone who wants to play applies first.', de: 'Ein Survival-Server nah an Vanilla, für die Java Edition. Wer mitspielen will, bewirbt sich zuerst.' }
	},
	about: { title: { en: 'What M4U is', de: 'Was M4U ist' }, body: none },
	join: {
		title: { en: 'How you get in', de: 'So kommst du rein' },
		steps: [
			{ title: { en: 'Join our Discord', de: 'Komm auf unseren Discord' }, body: { en: 'You need to be on it to play. Your result arrives there too.', de: 'Du musst drauf sein, um mitzuspielen. Dort kommt auch dein Ergebnis an.' } },
			{ title: { en: 'Send your application', de: 'Schick deine Bewerbung ab' }, body: { en: 'You log in with Discord and answer a few questions. They are saved as you type.', de: 'Du meldest dich mit Discord an und beantwortest ein paar Fragen. Sie werden beim Tippen gespeichert.' } },
			{ title: { en: 'Get your answer', de: 'Hol dir deine Antwort' }, body: { en: 'The team reads every application. Our bot messages you.', de: 'Das Team liest jede Bewerbung. Unser Bot schreibt dir.' } }
		]
	},
	expect: {
		title: { en: 'What to expect', de: 'Was dich erwartet' },
		items: [
			{ title: { en: 'Close to vanilla', de: 'Nah an Vanilla' }, body: { en: 'Survival on Java Edition. Bedrock isn’t supported.', de: 'Survival auf der Java Edition. Bedrock wird nicht unterstützt.' } },
			{ title: { en: 'PvP with rules', de: 'PvP mit Regeln' }, body: { en: 'Fighting is allowed. When and how is in the server rules.', de: 'Kämpfen ist erlaubt. Wann und wie, steht in den Serverregeln.' } },
			{ title: { en: 'Voice chat', de: 'Voicechat' }, body: { en: 'Simple Voice Chat runs on the server.', de: 'Simple Voice Chat läuft auf dem Server.' } }
		]
	},
	pictures: { title: { en: 'Pictures', de: 'Bilder' }, items: [] },
	events: { title: { en: 'Seasons and events', de: 'Seasons und Events' }, items: [] },
	week: { title: { en: 'Top of the week', de: 'Die Besten der Woche' } },
	team: { title: { en: 'Team', de: 'Team' }, items: [] },
	questions: { title: { en: 'Questions', de: 'Fragen' }, items: [] },
	rules: { intro: none, items: [] },
	imprint: { body: none },
	privacy: { body: none },
	menu: { items: [] },
	launch: { at: '', discord: '', address: '' }
};
/** Switched off until staff switch them on. */
export const OFF: ReadonlySet<PartId> = new Set(['events']);
