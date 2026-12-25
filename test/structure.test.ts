/** The areas stay apart: this is what keeps the site one codebase and not a knot. The rules are in the README, "How the server is built". */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const LIB = resolve('src/lib');
const SERVER = join(LIB, 'server');
const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(folder, e.name)) : /\.(ts|svelte)$/.test(e.name) ? [join(folder, e.name)] : []));
/** What a file imports from us, as paths. */
function imports(file: string): string[] {
	return [...readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map((m) => m[1]).filter((x) => x.startsWith('.') || x.startsWith('#lib/'))
		.map((x) => (x.startsWith('#lib/') ? join(LIB, x.slice(5)) : resolve(dirname(file), x)));
}
/** The folder under src/lib/server a path is in: core, an area, or '' for files right there (site.ts, web.ts). */
const area = (path: string): string | null => { const parts = relative(SERVER, path).split(sep); return parts[0] === '..' ? null : parts.length > 1 ? parts[0] : ''; };
const name = (path: string) => relative('.', path).split(sep).join('/');

test('the core knows no area, and areas only use each other through index.ts', () => {
	const wrong: string[] = [];
	for (const file of files(SERVER)) {
		const from = area(file);
		if (from === '') continue;
		for (const used of imports(file)) {
			const to = area(used);
			if (to === null || to === from || to === 'core') continue;
			if (from === 'core' || to === '' || !used.endsWith(`${sep}index.ts`)) wrong.push(`${name(file)} uses ${name(used)}`);
		}
	}
	assert.deepEqual(wrong, []);
});
test('pages use an area only through index.ts', () => {
	const wrong = files('src/routes').flatMap((file) => imports(resolve(file)).filter((used) => !['core', '', null].includes(area(used)) && !used.endsWith(`${sep}index.ts`)).map((used) => `${name(file)} uses ${name(used)}`));
	assert.deepEqual(wrong, []);
});
test('server logic needs no SvelteKit, and nothing for browsers reaches into the server', () => {
	const kit = files(SERVER).filter((file) => !file.endsWith(`${sep}web.ts`) && /from '(?:@sveltejs|\$app|\$env)/.test(readFileSync(file, 'utf8')));
	assert.deepEqual(kit.map(name), []);
	const leaks = [...files(LIB), ...files('src/routes')].filter((file) => area(resolve(file)) === null && !/\.server\.ts$|\+server\.ts$/.test(file))
		.filter((file) => [...readFileSync(file, 'utf8').matchAll(/import (?!type)[^;]*?from '([^']+)'/g)].some((m) => m[1].includes('/server/')));
	assert.deepEqual(leaks.map(name), []);
});
