/**
 * What staff can edit on the site: every part with its fields. The editor, the checks and the pages are all built from
 * this list, so a new field is one line here (and its label in i18n/content.ts).
 */
import type { Text } from './lang.ts';

export type FieldKind =
	/** One line, a short text, or a long one with headings, lists and links (rich.ts). In both languages. */
	| 'line' | 'text' | 'rich'
	/** The same in every language: a web address, a word (server address), a Minecraft name, a day, a day with time. */
	| 'link' | 'word' | 'player' | 'day' | 'moment'
	/** The id of an uploaded picture. */
	| 'picture';
export interface Field { kind: FieldKind; required?: true }
export interface List { list: Record<string, Field>; most: number }
export type Shape = Record<string, Field | List>;

export interface Player { name: string; uuid: string | null }
type Value<F> = F extends { list: infer L } ? { [K in keyof L]: Value<L[K]> }[]
	: F extends { kind: 'line' | 'text' | 'rich' } ? Text : F extends { kind: 'player' } ? Player : string;

const line = { kind: 'line' } as const, needed = { kind: 'line', required: true } as const, text = { kind: 'text' } as const;
const PARTS = {
	// The front page, from top to bottom. `headline` is always shown.
	headline: { title: needed, body: text, picture: { kind: 'picture' }, alt: line },
	open: { title: needed, body: text },
	about: { title: needed, body: { kind: 'rich' } },
	join: { title: needed, steps: { list: { title: needed, body: text }, most: 3 } },
	expect: { title: needed, items: { list: { title: needed, body: text }, most: 6 } },
	pictures: { title: needed, items: { list: { picture: { kind: 'picture', required: true }, alt: needed }, most: 12 } },
	events: { title: needed, items: { list: { title: needed, body: text, day: { kind: 'day' } }, most: 12 } },
	week: { title: needed },
	team: { title: needed, items: { list: { player: { kind: 'player', required: true }, role: needed }, most: 24 } },
	questions: { title: needed, items: { list: { title: needed, body: { kind: 'rich', required: true } }, most: 30 } },
	// Pages of their own.
	rules: { intro: text, items: { list: { title: needed, body: text }, most: 60 } },
	imprint: { body: { kind: 'rich' } },
	privacy: { body: { kind: 'rich' } },
	// Players' builds in the main menu of the modpack (server/content/menu.ts). A builder without a name shows without one.
	menu: { items: { list: { picture: { kind: 'picture', required: true }, builder: { kind: 'player' }, agreed: { kind: 'day', required: true } }, most: 60 } },
	launch: { at: { kind: 'moment' }, discord: { kind: 'link' }, address: { kind: 'word' } }
} as const satisfies Record<string, Shape>;

export type PartId = keyof typeof PARTS;
export type Part<Id extends PartId = PartId> = { [K in keyof (typeof PARTS)[Id]]: Value<(typeof PARTS)[Id][K]> };
export const PART_IDS = Object.keys(PARTS) as PartId[];
export const shapeOf = (id: PartId): Shape => PARTS[id];
export const isPart = (id: string): id is PartId => Object.hasOwn(PARTS, id);

/** Parts of the front page that can be switched off, in their order on the page. */
export const SWITCHED = ['about', 'join', 'expect', 'pictures', 'events', 'week', 'team', 'questions'] as const satisfies PartId[];
export type Switched = (typeof SWITCHED)[number];
export const isSwitched = (id: PartId): id is Switched => (SWITCHED as readonly PartId[]).includes(id);

/** Whether the website has a page to preview a part on. Without one, nothing of it is kept as a draft either. */
export const hasPreview = (id: PartId): boolean => id !== 'menu';

const MOST: Record<FieldKind, number> = { line: 120, text: 800, rich: 30_000, link: 300, word: 100, player: 16, day: 10, moment: 16, picture: 36 };

export const empty = (kind: FieldKind): Text | Player | string => (['line', 'text', 'rich'].includes(kind) ? { en: '', de: '' } : kind === 'player' ? { name: '', uuid: null } : '');
/** An entry of a list with nothing in it. */
export const emptyEntry = (list: List): Record<string, unknown> => Object.fromEntries(Object.entries(list.list).map(([name, field]) => [name, empty(field.kind)]));

const said = (value: unknown): boolean => (typeof value === 'string' ? value !== '' : typeof value === 'object' && value !== null && ('name' in value ? value.name !== '' : Object.values(value).some((v) => v !== '')));

export type FieldProblem = 'needed' | 'long' | 'link' | 'player' | 'day' | 'many'
	/** Only for the builds in the menu: the picture is too small or there twice, the day is still to come. */
	| 'small' | 'twice' | 'future';
/** What is wrong, by place: `title`, `items.2.body`. */
export type PartProblems = Record<string, FieldProblem>;

/** Reads what an editor sent. Unknown things are dropped, texts are trimmed, wrong ones are named. */
export function readPart(id: PartId, input: unknown): { value: Part; problems: PartProblems } {
	const problems: PartProblems = {};
	const object = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {});
	const string = (v: unknown): string => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '');
	const one = (at: string, field: Field, raw: unknown): unknown => {
		const { kind } = field;
		let value: Text | Player | string;
		if (kind === 'player') {
			const p = object(raw);
			value = { name: string(p.name), uuid: typeof p.uuid === 'string' && /^[0-9a-f-]{36}$/.test(p.uuid) ? p.uuid : null };
			if (value.name !== '' && !/^\w{3,16}$/.test(value.name)) problems[at] = 'player';
		} else if (typeof empty(kind) === 'object') {
			const t = object(raw);
			value = { en: string(t.en), de: string(t.de) };
			if (kind === 'line') value = { en: value.en.replace(/\s*\n\s*/g, ' '), de: value.de.replace(/\s*\n\s*/g, ' ') };
			if (Math.max(value.en.length, value.de.length) > MOST[kind]) problems[at] = 'long';
		} else {
			value = string(raw);
			if (value.length > MOST[kind]) problems[at] = 'long';
			else if (value !== '') {
				if (kind === 'link' && !/^https:\/\/[^\s"<>]+$/.test(value)) problems[at] = 'link';
				if (kind === 'day' && !isDay(value)) problems[at] = 'day';
				if (kind === 'moment' && !(/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(value) && isDay(value.slice(0, 10)))) problems[at] = 'day';
				if (kind === 'picture' && !/^[0-9a-f-]{36}$/.test(value)) value = '';
			}
		}
		if (field.required && !said(value)) problems[at] = 'needed';
		return value;
	};
	const given = object(input);
	const value = Object.fromEntries(Object.entries(shapeOf(id)).map(([name, field]) => {
		if (!('list' in field)) return [name, one(name, field, given[name])];
		const entries = Array.isArray(given[name]) ? given[name] as unknown[] : [];
		if (entries.length > field.most) problems[name] = 'many';
		return [name, entries.slice(0, field.most).map((entry, i) => Object.fromEntries(Object.entries(field.list).map(([key, f]) => [key, one(`${name}.${i}.${key}`, f, object(entry)[key])])))];
	}));
	return { value: value as Part, problems };
}

function isDay(value: string): boolean {
	const date = new Date(`${value}T00:00:00Z`);
	return /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Whether there is anything for visitors in it: a title alone says nothing. */
export function hasContent(id: PartId, value: Part): boolean {
	if (id === 'week') return true;
	return Object.entries(value).some(([name, v]) => name !== 'title' && name !== 'intro' && (Array.isArray(v) ? v.length > 0 : said(v)));
}

/** Every picture a value uses. */
export function picturesIn(id: PartId, value: Part): string[] {
	return Object.entries(shapeOf(id)).flatMap(([name, field]) => {
		const v = (value as Record<string, unknown>)[name];
		if (!('list' in field)) return field.kind === 'picture' && typeof v === 'string' && v !== '' ? [v] : [];
		return (v as Record<string, unknown>[]).flatMap((entry) => Object.entries(field.list).flatMap(([key, f]) => (f.kind === 'picture' && entry[key] !== '' ? [String(entry[key])] : [])));
	});
}

/** The same without these pictures. An entry that needs its picture goes with it. */
export function withoutPictures(id: PartId, value: Part, gone: (picture: string) => boolean): Part {
	const pictures = (fields: Record<string, Field>, entry: Record<string, unknown>) => Object.entries(fields).filter(([key, f]) => f.kind === 'picture' && entry[key] !== '' && gone(String(entry[key])));
	const cleared = (fields: Record<string, Field>, entry: Record<string, unknown>) => ({ ...entry, ...Object.fromEntries(pictures(fields, entry).map(([key]) => [key, ''])) });
	return Object.fromEntries(Object.entries(shapeOf(id)).map(([name, field]) => {
		const v = (value as Record<string, unknown>)[name];
		if (!('list' in field)) return [name, cleared({ [name]: field }, { [name]: v })[name]];
		return [name, (v as Record<string, unknown>[]).filter((entry) => !pictures(field.list, entry).some(([, f]) => f.required)).map((entry) => cleared(field.list, entry))];
	})) as Part;
}
