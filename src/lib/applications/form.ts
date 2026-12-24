/**
 * What an application form is, and every rule about its answers. The browser and the server use the
 * same functions, so a player sees exactly the checks the server makes. The server always checks again.
 */
import type { Text } from '../lang.ts';

export const FIELD_TYPES = ['short', 'long', 'number', 'choice', 'checkbox', 'date', 'minecraft', 'images'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const OPERATORS = ['is', 'isNot', 'atLeast', 'below', 'answered', 'notAnswered'] as const;
export type Operator = (typeof OPERATORS)[number];

/** `field` is a field's id, or one of FACTS (known about the applicant without asking). */
export interface Condition { field: string; op: Operator; value: string }
export const FACTS = ['@discord-days', '@attempt'] as const;

export interface Option { id: string; label: Text }
export interface Field {
	id: string;
	type: FieldType;
	label: Text;
	help: Text;
	required: boolean;
	/** Characters (short, long), the number (number) or how many (choice, images). */
	min: number | null;
	max: number | null;
	/** choice only: several answers allowed. */
	multiple: boolean;
	options: Option[];
	/** Asked only when this is true. It may only look at fields that come earlier. */
	showIf: Condition | null;
}
export interface Page { id: string; title: Text; fields: Field[] }
export interface Rule { id: string; when: Condition; action: 'stop' | 'flag'; text: Text }
export interface Reason { id: string; label: Text; message: Text }

export interface FormDefinition {
	title: Text;
	intro: Text;
	pages: Page[];
	rules: Rule[];
	reasons: Reason[];
	/** How many staff members must agree. */
	votes: { accept: number; reject: number };
	/** Days until a rejected player may apply again. */
	reapplyDays: number;
	/** Days an application is kept after the decision; accepted 0 = until staff or the player deletes it. */
	keepDays: { accepted: number; rejected: number };
	/** Discord role given on accept, or ''. */
	roleId: string;
	/** Accepted players are on the network whitelist. */
	whitelist: boolean;
}

export type Answer = string | number | boolean | string[];
export type Answers = Record<string, Answer>;
export interface Facts { discordDays: number; attempt: number }

export const LIMITS = {
	pages: 10, fields: 60, options: 30, rules: 30, reasons: 20, text: 2000, label: 300,
	short: 200, long: 5000, images: 8, votes: 20, days: 3650
} as const;

export const allFields = (form: FormDefinition): Field[] => form.pages.flatMap((page) => page.fields);

const isDate = (value: string): boolean => {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export function answered(value: Answer | undefined): boolean {
	if (value === undefined || value === false) return false;
	if (typeof value === 'string') return value.trim() !== '';
	if (Array.isArray(value)) return value.length > 0;
	return true;
}

export function holds(condition: Condition, answers: Answers, facts: Facts): boolean {
	const value: Answer | undefined = condition.field === '@discord-days' ? facts.discordDays
		: condition.field === '@attempt' ? facts.attempt : answers[condition.field];
	switch (condition.op) {
		case 'answered': return answered(value);
		case 'notAnswered': return !answered(value);
		case 'is': return matches(value, condition.value);
		case 'isNot': return !matches(value, condition.value);
		case 'atLeast': return answered(value) && Number(value) >= Number(condition.value);
		case 'below': return answered(value) && Number(value) < Number(condition.value);
	}
}

function matches(value: Answer | undefined, wanted: string): boolean {
	if (Array.isArray(value)) return value.includes(wanted);
	if (typeof value === 'boolean' || value === undefined) return String(value ?? false) === wanted;
	return String(value).trim().toLowerCase() === wanted.trim().toLowerCase();
}

/**
 * The fields this player is asked, in order. A field that isn't asked counts as unanswered for the
 * fields after it, so a hidden question can never open another one.
 */
export function visibleFields(form: FormDefinition, answers: Answers, facts: Facts): Field[] {
	const seen: Answers = {};
	const out: Field[] = [];
	for (const field of allFields(form)) {
		if (field.showIf !== null && !holds(field.showIf, seen, facts)) continue;
		out.push(field);
		const value = answers[field.id];
		if (value !== undefined) seen[field.id] = value;
	}
	return out;
}

/** Only the answers to questions that were asked, so nothing hidden is stored or shown to staff. */
export function askedAnswers(form: FormDefinition, answers: Answers, facts: Facts): Answers {
	const out: Answers = {};
	for (const field of visibleFields(form, answers, facts)) {
		const value = answers[field.id];
		if (answered(value)) out[field.id] = value as Answer;
	}
	return out;
}

export type Problem = { key: ProblemKey; n?: number };
export type ProblemKey = 'required' | 'too-short' | 'too-long' | 'not-a-number' | 'too-small' | 'too-big' | 'bad-choice'
	| 'too-few' | 'too-many' | 'bad-date' | 'bad-name';

/** What's wrong with one answer, or null. */
export function problem(field: Field, value: Answer | undefined): Problem | null {
	if (!answered(value)) return field.required ? { key: 'required' } : null;
	switch (field.type) {
		case 'short':
		case 'long': {
			const length = [...String(value).trim()].length;
			const cap = field.type === 'short' ? LIMITS.short : LIMITS.long;
			const max = Math.min(field.max ?? cap, cap);
			if (length > max) return { key: 'too-long', n: max };
			if (field.min !== null && length < field.min) return { key: 'too-short', n: field.min };
			return null;
		}
		case 'number': {
			if (typeof value !== 'number' || !Number.isFinite(value)) return { key: 'not-a-number' };
			if (field.min !== null && value < field.min) return { key: 'too-small', n: field.min };
			if (field.max !== null && value > field.max) return { key: 'too-big', n: field.max };
			return null;
		}
		case 'choice': {
			const picked = Array.isArray(value) ? value : [String(value)];
			if (picked.some((id) => !field.options.some((o) => o.id === id)) || new Set(picked).size !== picked.length) return { key: 'bad-choice' };
			if (!field.multiple) return picked.length === 1 ? null : { key: 'bad-choice' };
			if (field.min !== null && picked.length < field.min) return { key: 'too-few', n: field.min };
			if (field.max !== null && picked.length > field.max) return { key: 'too-many', n: field.max };
			return null;
		}
		case 'checkbox': return value === true ? null : { key: 'bad-choice' };
		case 'date': return isDate(String(value)) ? null : { key: 'bad-date' };
		case 'minecraft': return /^[A-Za-z0-9_]{3,16}$/.test(String(value)) ? null : { key: 'bad-name' };
		case 'images': {
			const ids = Array.isArray(value) ? value : [];
			const max = Math.min(field.max ?? 4, LIMITS.images);
			if (ids.length > max) return { key: 'too-many', n: max };
			if (field.min !== null && ids.length < field.min) return { key: 'too-few', n: field.min };
			return null;
		}
	}
}

/** Every problem on the questions this player is asked. */
export function problems(form: FormDefinition, answers: Answers, facts: Facts): Record<string, Problem> {
	const out: Record<string, Problem> = {};
	for (const field of visibleFields(form, answers, facts)) {
		const found = problem(field, answers[field.id]);
		if (found !== null) out[field.id] = found;
	}
	return out;
}

/** Rules that apply: `stop` keeps the player from sending, `flag` marks the application for staff. */
export function appliedRules(form: FormDefinition, answers: Answers, facts: Facts, action: Rule['action']): Rule[] {
	const asked = askedAnswers(form, answers, facts);
	return form.rules.filter((rule) => rule.action === action && holds(rule.when, asked, facts));
}

/** Reads one page's answers from a submitted browser form. Images are uploaded on their own. */
export function readAnswers(fields: Field[], data: FormData): Answers {
	const out: Answers = {};
	for (const field of fields) {
		const name = `a.${field.id}`;
		if (field.type === 'checkbox') {
			out[field.id] = data.get(name) === 'on';
		} else if (field.type === 'images' || (field.type === 'choice' && field.multiple)) {
			out[field.id] = data.getAll(name).filter((v): v is string => typeof v === 'string' && v !== '').slice(0, LIMITS.options);
		} else {
			const raw = data.get(name);
			const text = typeof raw === 'string' ? raw.replace(/\r\n/g, '\n').slice(0, LIMITS.long + 1) : '';
			if (field.type === 'number') {
				const number = Number(text.trim().replace(',', '.'));
				out[field.id] = text.trim() === '' ? '' : Number.isFinite(number) ? number : text.trim();
			} else {
				out[field.id] = field.type === 'long' ? text : text.trim();
			}
		}
	}
	return out;
}

// ---------------------------------------------------------------- reading a definition

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** What is wrong with a definition, and where: question `n`, choice `m` of it. The editor has the words (`fault.…`). */
export interface Fault { at: FaultPlace; key: FaultKey; n?: number; m?: number; min?: number; max?: number }
export type FaultPlace = 'form' | 'title' | 'pages' | 'page' | 'questions' | 'question' | 'choice' | 'rules' | 'rule' | 'reasons' | 'reason' | 'votesAccept' | 'votesReject' | 'reapply' | 'keepAccepted' | 'keepRejected' | 'role';
export type FaultKey = 'no-text' | 'too-many' | 'bad-number' | 'bad-id' | 'id-twice' | 'not-earlier' | 'bad-comparison' | 'needs-number' | 'bad-type' | 'min-above-max' | 'bad-limit'
	| 'few-choices' | 'no-questions' | 'no-pages' | 'two-names' | 'bad-action' | 'bad-role' | 'whitelist-name';
type Where = Pick<Fault, 'at' | 'n' | 'm'>;

/** A definition from the editor or the database: every part checked, or the list of what is wrong. */
export function parseDefinition(input: unknown): { ok: true; form: FormDefinition } | { ok: false; faults: Fault[] } {
	const faults: Fault[] = [];
	const bad = (where: Where, key: FaultKey, limits: Pick<Fault, 'min' | 'max'> = {}): void => { faults.push({ ...where, key, ...limits }); };
	const form = { at: 'form' } as const;
	const object = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {});
	const list = (v: unknown, max: number, where: Where): unknown[] => {
		if (!Array.isArray(v)) return [];
		if (v.length > max) bad(where, 'too-many', { max });
		return v.slice(0, max);
	};
	const text = (v: unknown, max: number): Text => {
		const o = object(v);
		const one = (x: unknown) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
		return { en: one(o.en), de: one(o.de) };
	};
	const filled = (v: Text, where: Where): Text => {
		if (v.en === '' && v.de === '') bad(where, 'no-text');
		return v;
	};
	const whole = (v: unknown, min: number, max: number, fallback: number, at: FaultPlace): number => {
		if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
			bad({ at }, 'bad-number', { min, max });
			return fallback;
		}
		return v;
	};
	const ids = new Set<string>();
	const id = (v: unknown, where: Where): string => {
		if (typeof v !== 'string' || !ID.test(v)) {
			bad(where, 'bad-id');
			return 'x';
		}
		return v;
	};
	const condition = (v: unknown, known: Set<string>, where: Where): Condition => {
		const o = object(v);
		const field = typeof o.field === 'string' ? o.field : '';
		if (!known.has(field) && !(FACTS as readonly string[]).includes(field)) bad(where, 'not-earlier');
		const op = OPERATORS.find((x) => x === o.op);
		if (op === undefined) bad(where, 'bad-comparison');
		const value = typeof o.value === 'string' ? o.value.trim().slice(0, LIMITS.label) : '';
		if ((op === 'atLeast' || op === 'below') && (value === '' || !Number.isFinite(Number(value)))) bad(where, 'needs-number');
		return { field, op: op ?? 'answered', value };
	};

	const root = object(input);
	const title = filled(text(root.title, LIMITS.label), { at: 'title' });
	const known = new Set<string>();
	let count = 0;
	const pages = list(root.pages, LIMITS.pages, { at: 'pages' }).map((p, pageIndex): Page => {
		const page = object(p);
		const here = { at: 'page', n: pageIndex + 1 } as const;
		const fields = list(page.fields, LIMITS.fields, here).map((f): Field => {
			count += 1;
			const raw = object(f);
			const where = { at: 'question', n: count } as const;
			const fieldId = id(raw.id, where);
			if (ids.has(fieldId)) bad(where, 'id-twice');
			ids.add(fieldId);
			const type = FIELD_TYPES.find((x) => x === raw.type);
			if (type === undefined) bad(where, 'bad-type');
			const bound = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
			const min = bound(raw.min);
			const max = bound(raw.max);
			if (min !== null && max !== null && min > max) bad(where, 'min-above-max');
			if (type !== 'number' && ((min ?? 0) < 0 || (max ?? 1) < 1)) bad(where, 'bad-limit');
			const options = type === 'choice' ? list(raw.options, LIMITS.options, where).map((o, i): Option => {
				const option = object(o);
				const place = { at: 'choice', n: where.n, m: i + 1 } as const;
				return { id: id(option.id, place), label: filled(text(option.label, LIMITS.label), place) };
			}) : [];
			if (type === 'choice' && options.length < 2) bad(where, 'few-choices');
			if (new Set(options.map((o) => o.id)).size !== options.length) bad(where, 'id-twice');
			const showIf = raw.showIf === null || raw.showIf === undefined ? null : condition(raw.showIf, known, where);
			known.add(fieldId);
			return {
				id: fieldId, type: type ?? 'short', label: filled(text(raw.label, LIMITS.label), where), help: text(raw.help, LIMITS.text),
				required: raw.required === true, min, max, multiple: type === 'choice' && raw.multiple === true, options, showIf
			};
		});
		if (fields.length === 0) bad(here, 'no-questions');
		return { id: id(page.id, here), title: filled(text(page.title, LIMITS.label), here), fields };
	});
	if (pages.length === 0) bad(form, 'no-pages');
	if (count > LIMITS.fields) bad({ at: 'questions' }, 'too-many', { max: LIMITS.fields });
	if (pages.flatMap((p) => p.fields).filter((f) => f.type === 'minecraft').length > 1) bad(form, 'two-names');

	const rules = list(root.rules, LIMITS.rules, { at: 'rules' }).map((r, i): Rule => {
		const rule = object(r);
		const where = { at: 'rule', n: i + 1 } as const;
		if (rule.action !== 'stop' && rule.action !== 'flag') bad(where, 'bad-action');
		return {
			id: id(rule.id, where), when: condition(rule.when, known, where),
			action: rule.action === 'stop' ? 'stop' : 'flag', text: filled(text(rule.text, LIMITS.label), where)
		};
	});
	const reasons = list(root.reasons, LIMITS.reasons, { at: 'reasons' }).map((r, i): Reason => {
		const reason = object(r);
		const where = { at: 'reason', n: i + 1 } as const;
		return { id: id(reason.id, where), label: filled(text(reason.label, LIMITS.label), where), message: text(reason.message, LIMITS.text) };
	});
	for (const [at, items] of [['pages', pages], ['rules', rules], ['reasons', reasons]] as const) if (new Set(items.map((x) => x.id)).size !== items.length) bad({ at }, 'id-twice');
	const votes = object(root.votes);
	const keep = object(root.keepDays);
	const roleId = typeof root.roleId === 'string' ? root.roleId.trim() : '';
	if (roleId !== '' && !/^\d{15,22}$/.test(roleId)) bad({ at: 'role' }, 'bad-role');
	const whitelist = root.whitelist === true;
	if (whitelist && !pages.flatMap((p) => p.fields).some((f) => f.type === 'minecraft' && f.required && f.showIf === null)) {
		bad(form, 'whitelist-name');
	}
	const definition: FormDefinition = {
		title, intro: text(root.intro, LIMITS.text), pages, rules, reasons,
		votes: { accept: whole(votes.accept, 1, LIMITS.votes, 1, 'votesAccept'), reject: whole(votes.reject, 1, LIMITS.votes, 1, 'votesReject') },
		reapplyDays: whole(root.reapplyDays, 0, LIMITS.days, 14, 'reapply'),
		keepDays: { accepted: whole(keep.accepted, 0, LIMITS.days, 0, 'keepAccepted'), rejected: whole(keep.rejected, 1, LIMITS.days, 90, 'keepRejected') },
		roleId, whitelist
	};
	return faults.length > 0 ? { ok: false, faults } : { ok: true, form: definition };
}

/** The form a new installation starts with: joining the SMP. Closed until staff opens it. */
export function starterForm(): FormDefinition {
	const none: Text = { en: '', de: '' };
	const field = (id: string, type: FieldType, en: string, de: string, more: Partial<Field> = {}): Field =>
		({ id, type, label: { en, de }, help: none, required: true, min: null, max: null, multiple: false, options: [], showIf: null, ...more });
	const yesNo = [{ id: 'yes', label: { en: 'Yes', de: 'Ja' } }, { id: 'no', label: { en: 'No', de: 'Nein' } }];
	return {
		title: { en: 'Join M4U', de: 'M4U beitreten' },
		intro: { en: 'Staff read every application. You see the result here, and our bot messages you on Discord.', de: 'Das Team liest jede Bewerbung. Das Ergebnis siehst du hier, und unser Bot schreibt dir auf Discord.' },
		pages: [
			{ id: 'about', title: { en: 'About you', de: 'Über dich' }, fields: [
				field('minecraft', 'minecraft', 'Your Minecraft name', 'Dein Minecraft-Name', { help: { en: 'Java Edition. We check that the account exists.', de: 'Java Edition. Wir prüfen, ob es den Account gibt.' } }),
				field('age', 'number', 'How old are you?', 'Wie alt bist du?', { min: 1, max: 120, help: {
					en: 'We ask because many players are 16 to 20, so we know who plays together.', de: 'Wir fragen, weil viele Spieler zwischen 16 und 20 sind. So wissen wir, wer miteinander spielt.'
				} })
			] },
			{ id: 'playing', title: { en: 'Playing on M4U', de: 'Spielen auf M4U' }, fields: [
				field('plans', 'long', 'What do you want to do on M4U?', 'Was hast du auf M4U vor?', { min: 40, max: 1000 }),
				field('before', 'choice', 'Have you played on a server like this before?', 'Hast du schon auf so einem Server gespielt?', { options: yesNo }),
				field('servers', 'short', 'Which servers?', 'Auf welchen Servern?', { showIf: { field: 'before', op: 'is', value: 'yes' } }),
				field('builds', 'images', 'Pictures of your builds', 'Bilder von deinen Bauwerken', { required: false, max: 4 })
			] },
			{ id: 'rules', title: { en: 'Rules', de: 'Regeln' }, fields: [
				field('banned', 'choice', 'Have you been banned on another server?', 'Wurdest du auf einem anderen Server gebannt?', { options: yesNo }),
				field('why', 'long', 'What happened?', 'Was ist passiert?', { max: 1000, showIf: { field: 'banned', op: 'is', value: 'yes' } }),
				field('agree', 'checkbox', 'I have read the server rules and will follow them.', 'Ich habe die Serverregeln gelesen und halte mich daran.')
			] }
		],
		rules: [
			{ id: 'new-discord', when: { field: '@discord-days', op: 'below', value: '30' }, action: 'flag', text: { en: 'Discord account is less than 30 days old', de: 'Discord-Account ist jünger als 30 Tage' } },
			{ id: 'was-banned', when: { field: 'banned', op: 'is', value: 'yes' }, action: 'flag', text: { en: 'Was banned on another server', de: 'Wurde auf einem anderen Server gebannt' } }
		],
		reasons: [
			{ id: 'little', label: { en: 'Too little information', de: 'Zu wenig Angaben' }, message: { en: 'Tell us a bit more about yourself and what you want to do.', de: 'Erzähl uns etwas mehr über dich und was du vorhast.' } },
			{ id: 'age', label: { en: 'Too young', de: 'Zu jung' }, message: none },
			{ id: 'rules', label: { en: 'Doesn’t fit our rules', de: 'Passt nicht zu unseren Regeln' }, message: none }
		],
		votes: { accept: 1, reject: 1 }, reapplyDays: 14, keepDays: { accepted: 0, rejected: 90 }, roleId: '', whitelist: true
	};
}
