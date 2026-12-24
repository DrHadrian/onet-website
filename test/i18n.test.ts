import { test } from 'node:test';
import assert from 'node:assert/strict';
import { files, keys, t } from '../src/lib/i18n/index.ts';

test('every text exists in both languages with the same placeholders', () => {
	for (const key of keys) {
		const [en, de] = [t('en', key), t('de', key)];
		assert.ok(en.trim() && de.trim(), key);
		const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
		assert.deepEqual(holes(en), holes(de), key);
	}
});
test('no key is in two areas', () => {
	const all = Object.values(files).flatMap((file) => Object.keys(file));
	assert.equal(new Set(all).size, all.length);
});
test('wording rules: no exclamation marks in errors, "du" in German', () => {
	for (const key of keys) {
		assert.ok(!/\b(Sie|Ihnen|Ihre?n?)\b/.test(t('de', key)), `${key} says Sie`);
		if (/^(bad|refused|error)\./.test(key)) assert.ok(!/!/.test(t('en', key) + t('de', key)), key);
	}
});
