import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { changed, ownColours, stamped, strays } from '../src/lib/kit/check.ts';
import { kitTexts } from '../src/lib/kit/text.ts';

test(`the o-net kit is unchanged (${stamped().version}, ${stamped().fingerprint})`, () => {
	assert.deepEqual(changed(), [], 'changed without a new version; see src/lib/kit/README.md');
});
test('the site builds on the kit: no fonts, sizes, corners or shadows of its own', () => {
	assert.deepEqual(strays(), []);
});
test('no colour is written anywhere but in colours.ts', () => {
	assert.deepEqual(ownColours(), []);
	// The search finds them in every kind of file.
	const folder = mkdtempSync(join(tmpdir(), 'colours-'));
	const files = { 'a.ts': "const x = '#4da3ff';", 'b.svelte': '<p style="color: rgb(1 2 3)">x</p>', 'c.svg': '<path fill="#fff"/>', 'd.html': '<meta content="#101010">', 'e.css': '.x { color: oklch(50% 0.1 20); }' };
	for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
	assert.equal(ownColours(Object.keys(files).map((name) => join(folder, name))).length, 5);
});
test('the frame says everything in both languages', () => {
	for (const [key, [en, de]] of Object.entries(kitTexts)) assert.ok(en.trim() && de.trim(), key);
});
