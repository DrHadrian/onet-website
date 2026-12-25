/**
 * Every colour of o-net comes from the five below. Everything else is calculated: papers, lines, text, hover, focus,
 * charts, light and dark. Text is moved until it can be read, so no choice here can make a page unreadable.
 *
 * To change the colours: edit BASE, run `npm run colours`, look at `/kit` in the demo, run `npm test`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ICON, ICON_BOX } from './logo.ts';

export interface Base {
	/** The main colour: buttons, links, focus, charts. */
	accent: string;
	/** Text and dark areas; its tint is in every paper and line too. */
	ink: string;
	success: string;
	error: string;
	/** First places, and warnings. */
	highlight: string;
}

export const BASE: Base = {
	accent: '#D32E5E',
	ink: '#14161C',
	success: '#007A5E',
	error: '#A83A00',
	highlight: '#F2C14E'
};

const NAMES = [
	'paper', 'paper-2', 'paper-3', 'ink', 'ink-2', 'muted', 'rule', 'accent', 'accent-hover', 'accent-ink', 'accent-text', 'focus',
	'flag', 'gold', 'gold-ink', 'success', 'error', 'chart-1', 'chart-2', 'chart-3', 'chart-4'
] as const;
export type ColourName = (typeof NAMES)[number];
export type Colours = Record<ColourName, string>;

/** WCAG asks for 4.5:1. A little more, so rounding never falls below it. */
const READABLE = 4.55;

// ---------------------------------------------------------------- colour maths (OKLab, so equal steps look equal)

type Triple = [number, number, number];
interface Lch { L: number; C: number; H: number }

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const screen = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const rgb = (hex: string) => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Triple;

function toLab([r, g, b]: Triple): Triple {
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromLab([L, a, b]: Triple): Triple {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const toLch = (hex: string): Lch => {
	const [L, a, b] = toLab(rgb(hex));
	return { L, C: Math.hypot(a, b), H: Math.atan2(b, a) };
};
/** As a hex value. The colour gets paler until a screen can show it. */
function toHex({ L, C, H }: Lch): string {
	let chroma = C;
	let value = fromLab([L, chroma * Math.cos(H), chroma * Math.sin(H)]);
	while (chroma > 0 && !value.every((x) => x >= -1e-4 && x <= 1.0001)) {
		chroma -= 0.002;
		value = fromLab([L, chroma * Math.cos(H), chroma * Math.sin(H)]);
	}
	return '#' + value.map((x) => Math.round(Math.min(1, Math.max(0, screen(Math.max(0, x)))) * 255).toString(16).padStart(2, '0')).join('');
}

const luminance = (hex: string) => { const [r, g, b] = rgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrast(a: string, b: string): number {
	const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (high + 0.05) / (low + 0.05);
}

/** How eyes without red, green or blue cones see a colour (Machado, Oliveira & Fernandes 2009, full strength). */
const EYES: Record<string, number[]> = {
	all: [1, 0, 0, 0, 1, 0, 0, 0, 1],
	'no red': [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
	'no green': [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
	'no blue': [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039]
};
const seen = (hex: string): Triple[] => {
	const c = rgb(hex);
	return Object.values(EYES).map((m) => toLab([0, 3, 6].map((i) => Math.min(1, Math.max(0, m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2]))) as Triple));
};
const gap = (a: Triple[], b: Triple[]) => 100 * Math.min(...a.map((x, i) => Math.hypot(x[0] - b[i][0], x[1] - b[i][1], x[2] - b[i][2])));
/** The smallest difference between two colours over all kinds of eyes. About 2 is just visible. */
export const difference = (a: string, b: string): number => gap(seen(a), seen(b));

// ---------------------------------------------------------------- from five colours to all of them

/** Darker on light papers, lighter on dark ones, until it can be read on all of them. */
function readable(colour: Lch, papers: string[], dark: boolean): string {
	const c = { ...colour };
	for (let i = 0; i < 200 && papers.some((p) => contrast(toHex(c), p) < READABLE); i++) c.L = Math.min(1, Math.max(0, c.L + (dark ? 0.005 : -0.005)));
	return toHex(c);
}

interface Option { value: string; cost: number; eyes: Triple[] }

/**
 * Success, error and warning stay as close to their base colour as they can, but have to be readable and different from
 * the main colour and from each other for all kinds of eyes. Tries small turns of the colour circle and picks the best mix.
 */
function signals(base: Base, link: string, papers: string[], dark: boolean): { success: string; error: string; flag: string } {
	const options = (hex: string, turns: number[], most: number): Option[] => {
		const c = toLch(hex);
		const out = new Map<string, Option>();
		for (const turn of turns) {
			for (let L = dark ? 0.62 : 0.3; L <= (dark ? 0.92 : 0.56); L += 0.02) {
				const value = toHex({ L, C: Math.min(c.C, most), H: c.H + (turn * Math.PI) / 180 });
				if (out.has(value) || papers.some((p) => contrast(value, p) < READABLE)) continue;
				const paler = Math.max(0, Math.min(c.C, most, 0.13) - toLch(value).C);
				out.set(value, { value, cost: Math.abs(turn) / 25 + Math.abs(L - (dark ? 0.76 : 0.47)) * 14 + paler * 60, eyes: seen(value) });
			}
		}
		return [...out.values()];
	};
	const main = seen(link);
	let best: { score: number; success: Option; error: Option } | null = null;
	const errors = options(base.error, [0, 8, 16, -8], 0.19);
	for (const success of options(base.success, [0, 12, 24, 36, -12], 0.15)) {
		const fromMain = gap(success.eyes, main);
		for (const error of errors) {
			const least = Math.min(fromMain, gap(error.eyes, main), gap(success.eyes, error.eyes));
			const score = Math.min(least, 7) * 3 - success.cost - error.cost;
			if (best === null || score > best.score) best = { score, success, error };
		}
	}
	const { success, error } = best!;
	let flag: { score: number; value: string } | null = null;
	for (const option of options(base.highlight, [0, 8], 0.13)) {
		const score = Math.min(gap(option.eyes, error.eyes), gap(option.eyes, success.eyes), 5) * 3 - option.cost;
		if (flag === null || score > flag.score) flag = { score, value: option.value };
	}
	return { success: success.value, error: error.value, flag: flag!.value };
}

export function colours(base: Base, dark: boolean): Colours {
	const main = toLch(base.accent);
	const { C, H } = toLch(base.ink);
	const tint = Math.min(C, 0.025);
	const grey = (L: number, part: number) => toHex({ L, C: tint * part, H });
	const paper = dark ? grey(0.17, 0.55) : grey(0.978, 0.22);
	const paper2 = dark ? grey(0.2, 0.55) : grey(0.952, 0.3);
	const paper3 = dark ? grey(0.24, 0.55) : grey(0.922, 0.42);
	const papers = [paper, paper2, paper3];

	const white = '#ffffff';
	const black = grey(dark ? 0.15 : 0.17, 1);
	const labelOn = (fill: string) => (contrast(white, fill) >= READABLE ? white : black);
	/** Away from middle tones neither a white nor a black label can be read on. */
	const carrying = (colour: Lch, step: number): Lch => {
		const c = { ...colour };
		for (let i = 0; i < 80 && contrast(labelOn(toHex(c)), toHex(c)) < READABLE; i++) c.L += step;
		return c;
	};

	const colourless = main.C < 0.03;
	const accent = carrying(!dark ? main : { ...main, L: Math.max(main.L, colourless ? 0.93 : 0.72), C: colourless ? main.C : Math.min(Math.max(main.C, 0.1), 0.15) }, dark ? 0.005 : -0.005);
	const label = labelOn(toHex(accent));
	const hover = { ...accent, L: accent.L + (dark ? 0.05 : label === white && main.L < 0.35 ? 0.09 : -0.05) };
	for (let i = 0; i < 60 && contrast(label, toHex(hover)) < READABLE; i++) hover.L += label === white ? -0.005 : 0.005;

	const link = readable(accent, papers, dark);
	const highlight = toLch(base.highlight);
	const gold = toHex(carrying(dark ? { ...highlight, L: Math.max(highlight.L, 0.8) } : highlight, 0.005));
	const [chart1, chart2, chart3, chart4] = (dark ? [0.85, 0.72, 0.6, 0.46] : [0.42, 0.56, 0.7, 0.83]).map((L, i) => toHex({ L, C: Math.min(main.C, [0.13, 0.14, 0.12, 0.07][i]), H: main.H }));

	return {
		paper, 'paper-2': paper2, 'paper-3': paper3,
		ink: dark ? grey(0.94, 0.4) : grey(0.22, 1),
		'ink-2': readable({ L: dark ? 0.8 : 0.38, C: tint, H }, papers, dark),
		muted: readable({ L: dark ? 0.66 : 0.52, C: tint * 0.8, H }, papers, dark),
		rule: dark ? grey(0.31, 0.65) : grey(0.875, 0.5),
		accent: toHex(accent), 'accent-hover': toHex(hover), 'accent-ink': label, 'accent-text': link, focus: link,
		gold, 'gold-ink': labelOn(gold), ...signals(base, link, papers, dark),
		'chart-1': chart1, 'chart-2': chart2, 'chart-3': chart3, 'chart-4': chart4
	};
}

/** Every text colour with every ground it stands on. */
export function readings(c: Colours): { text: ColourName; on: ColourName; ratio: number }[] {
	const pairs: [ColourName, ColourName][] = [['accent-ink', 'accent'], ['accent-ink', 'accent-hover'], ['gold-ink', 'gold'], ['paper', 'ink']];
	for (const text of ['ink', 'ink-2', 'muted', 'accent-text', 'flag', 'success', 'error'] as const) for (const on of ['paper', 'paper-2', 'paper-3'] as const) pairs.push([text, on]);
	return pairs.map(([text, on]) => ({ text, on, ratio: contrast(c[text], c[on]) }));
}

// ---------------------------------------------------------------- the files made from them

/** What `npm run colours` writes, by path from the root of the repository. */
export function written(base: Base): Record<string, string> {
	const [light, dark] = [colours(base, false), colours(base, true)];
	const list = (c: Colours, indent: string) => NAMES.map((name) => `${indent}--color-${name}: ${c[name]};`).join('\n');
	const note = 'Written by `npm run colours` from src/lib/kit/colours.ts. Never edit it by hand.';
	return {
		'src/lib/kit/colours.css': `/* ${note} */
:root {
${list(light, '\t')}
}

[data-mode="dark"] {
${list(dark, '\t')}
}

@media (prefers-color-scheme: dark) {
	:root:not([data-mode]) {
${list(dark, '\t\t')}
	}
}
`,
		'src/lib/kit/colours.json': JSON.stringify({ note, light: sorted(light), dark: sorted(dark) }, null, '\t') + '\n',
		'static/favicon.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${ICON_BOX}"><path fill="${base.accent}" fill-rule="evenodd" d="${ICON.o}"/><path fill="${base.success}" fill-rule="evenodd" d="${ICON.leaf}"/></svg>\n`
	};
}
const sorted = (c: Colours) => Object.fromEntries(NAMES.map((name) => [name, c[name]]));

const ROOT = new URL('../../../', import.meta.url);
/** Written files that no longer match BASE. */
export const outdated = (): string[] => Object.entries(written(BASE)).filter(([path, text]) => {
	try { return readFileSync(new URL(path, ROOT), 'utf8').replaceAll('\r\n', '\n') !== text; } catch { return true; }
}).map(([path]) => path);

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1] && process.argv.includes('--write')) {
	const files = Object.entries(written(BASE));
	for (const [path, text] of files) writeFileSync(new URL(path, ROOT), text);
	console.log(`Written: ${files.map(([path]) => path).join(', ')}`);
}
