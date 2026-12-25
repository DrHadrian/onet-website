/**
 * Keeps o-net's look in one place: the kit is unchanged, the site builds on it instead of beside it, and no colour
 * is written anywhere but in colours.ts.
 * Runs with `npm test` (test/kit.test.ts). After a wanted change to the kit: `node src/lib/kit/check.ts --stamp 2.1.0`.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = dirname(fileURLToPath(import.meta.url));
const SRC = join(KIT, '..', '..');
const STATIC = join(SRC, '..', 'static');
/** The five colours, what is written from them, and the logo with its own. */
const COLOUR_FILES = ['lib/kit/colours.ts', 'lib/kit/colours.css', 'lib/kit/colours.json', 'lib/kit/logo.ts', '../static/favicon.svg'];

export interface Stamp { version: string; fingerprint: string; files: Record<string, string> }

// Windows may check files out with other line endings; that is not a change.
const read = (path: string) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
function walk(folder: string): string[] {
	return readdirSync(folder, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(folder, e.name)) : [join(folder, e.name)]));
}

export function measure(version: string): Stamp {
	const files = Object.fromEntries(walk(KIT).map((f) => relative(KIT, f).split(sep).join('/')).filter((f) => f !== 'kit.json').sort().map((f) => [f, hash(read(join(KIT, f)))]));
	return { version, fingerprint: hash(version + JSON.stringify(files)), files };
}
export const stamped = (): Stamp => JSON.parse(read(join(KIT, 'kit.json'))) as Stamp;

/** Files that differ from kit.json, are missing or are new. */
export function changed(): string[] {
	const is = stamped();
	const now = measure(is.version);
	const names = new Set([...Object.keys(is.files), ...Object.keys(now.files)]);
	const list = [...names].filter((f) => is.files[f] !== now.files[f]);
	return list.length === 0 && is.fingerprint !== now.fingerprint ? ['kit.json'] : list;
}

const plain = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
const classes = (selector: string) => [...selector.matchAll(/\.(-?[a-z_][\w-]*)/gi)].map((m) => m[1]);
function selectors(css: string): { text: string; line: number }[] {
	return [...css.matchAll(/([^{};]+)\{/g)].filter((m) => !m[1].trim().startsWith('@'))
		.flatMap((m) => m[1].split(',').map((text) => ({ text: text.trim(), line: css.slice(0, m.index).split('\n').length })));
}

/** A colour as a value, in any kind of file. */
const COLOUR = /(?<![\w&-])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b0x(?:ff)?[0-9a-f]{6}\b/i;
const OWN_LOOK: [RegExp, string][] = [
	[/(?:color|background|border|outline|fill|stroke)[\w-]*\s*:[^;}]*(?<![\w-])(?:white|black|red|green|blue|gr[ae]y|orange|yellow|gold|purple|pink)\b/i, 'a named colour; use a --color-… token'],
	[/font-family\s*:(?!\s*var\(--font-)/i, 'a font of its own; use --font-body or --font-outlier'],
	[/font-size\s*:\s*[\d.]+(?:px|rem|em)/i, 'a font size of its own; use a --text-… token'],
	[/border-radius\s*:\s*[1-9]/i, 'a corner of its own; use a --radius-… token'],
	[/(?:linear|radial|conic)-gradient\(/i, 'a gradient; the look has none'],
	[/box-shadow\s*:(?!\s*(?:none|inset))|drop-shadow\(/i, 'a shadow; the look has none'],
	[/text-transform\s*:\s*uppercase/i, 'capitals only; the look uses sentence case']
];

/** Every colour written down outside the files made for it, as "file:line". Pages, scripts, styles and drawings alike. */
export function ownColours(files = [...walk(SRC), ...walk(STATIC)]): string[] {
	return files.filter((f) => /\.(css|svelte|ts|js|html|svg|json)$/.test(f)).flatMap((f) => {
		const name = relative(SRC, f).split(sep).join('/');
		if (COLOUR_FILES.includes(name)) return [];
		const text = f.endsWith('.css') ? plain(read(f)) : read(f);
		return text.split('\n').flatMap((line, i) => (COLOUR.test(line) ? [`${name}:${i + 1}`] : []));
	});
}

/** Every place where the site leaves the kit, as "file:line what". */
export function strays(): string[] {
	const found: string[] = [];
	const files = walk(SRC).filter((f) => !f.startsWith(KIT + sep));
	const kit = plain(['kit.css', 'base.css', 'tokens.css', 'colours.css'].map((f) => read(join(KIT, f))).join('\n'));
	const shared = new Set(selectors(kit).flatMap((s) => classes(s.text)));
	const known = new Set(shared);
	const tokens = new Set([...kit.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
	const styles = files.filter((f) => f.endsWith('.css')).map((f) => ({ f, css: plain(read(f)) }));
	for (const { css } of styles) {
		for (const s of selectors(css)) for (const c of classes(s.text)) known.add(c);
	}
	const at = (f: string, line: number, what: string) => found.push(`${relative(SRC, f).split(sep).join('/')}:${line} ${what}`);
	for (const { f, css } of styles) {
		for (const s of selectors(css)) {
			const used = classes(s.text);
			if (/^(from|to|[\d.]+%)$/.test(s.text)) continue;
			if (used.every((c) => shared.has(c))) at(f, s.line, `"${s.text}" changes a shared part; change the kit, or add a class of the site's own`);
		}
	}
	for (const f of files.filter((x) => /\.(css|svelte)$/.test(x))) {
		const whole = f.endsWith('.css') ? plain(read(f)) : read(f);
		// In a component only what styles something counts: <style> and style="…".
		const parts = f.endsWith('.css') ? [{ start: 0, text: whole }]
			: [...whole.matchAll(/<style[^>]*>([\s\S]*?)<\/style>|\sstyle=(?:"([^"]*)"|\{([^}]*)\})/g)].map((m) => ({ start: m.index, text: m[1] ?? m[2] ?? m[3] ?? '' }));
		for (const part of parts) {
			const first = whole.slice(0, part.start).split('\n').length;
			part.text.split('\n').forEach((text, i) => {
				for (const [pattern, what] of OWN_LOOK) if (pattern.test(text)) at(f, first + i, what);
				for (const m of text.matchAll(/var\((--[\w-]+)/g)) if (!tokens.has(m[1])) at(f, first + i, `${m[1]} is not a token of the kit`);
			});
		}
		if (!f.endsWith('.svelte')) continue;
		if (/<style\b/.test(whole)) at(f, whole.slice(0, whole.indexOf('<style')).split('\n').length, 'styles in a component; put them into src/styles/app.css');
		for (const m of whole.matchAll(/\sclass="([^"]*)"/g)) {
			for (const c of m[1].replace(/\S*\{[^}]*\}\S*/g, ' ').split(/\s+/).filter(Boolean)) if (!known.has(c)) at(f, whole.slice(0, m.index).split('\n').length, `class "${c}" has no style`);
		}
	}
	return found;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === '--stamp') {
	const version = process.argv[3] ?? '';
	if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Give the new version: node src/lib/kit/check.ts --stamp 2.1.0');
	const stamp = measure(version);
	writeFileSync(join(KIT, 'kit.json'), JSON.stringify(stamp, null, '\t') + '\n');
	console.log(`o-net kit ${version}, fingerprint ${stamp.fingerprint}`);
}
