import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, colours, difference, outdated, readings, type Base } from '../src/lib/kit/colours.ts';
import { previewSvg } from '../src/lib/server/core/preview.ts';

const MODES = [['light', false], ['dark', true]] as const;

test('the written colour files match the five base colours', () => {
	assert.deepEqual(outdated(), [], 'run `npm run colours`');
});
for (const [name, dark] of MODES) {
	test(`${name}: every text can be read on every ground (4.5:1)`, () => {
		assert.deepEqual(readings(colours(BASE, dark)).filter((r) => r.ratio < 4.5), []);
	});
	test(`${name}: main colour, success and error differ for all kinds of eyes`, () => {
		const c = colours(BASE, dark);
		for (const [a, b] of [['accent-text', 'success'], ['accent-text', 'error'], ['success', 'error']] as const) {
			assert.ok(difference(c[a], c[b]) >= 5, `${a} and ${b}: ${difference(c[a], c[b]).toFixed(1)}`);
		}
		assert.ok(difference(c.flag, c.error) >= 4 && difference(c.flag, c.success) >= 4, 'warnings');
	});
}
test('no choice of base colours can make a page unreadable', () => {
	let seed = 7;
	const any = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return `#${(seed >>> 8).toString(16).padStart(6, '0')}`; };
	const sets: Base[] = [{ accent: '#ffffff', ink: '#ffffff', success: '#ffffff', error: '#ffffff', highlight: '#ffffff' }, { accent: '#000000', ink: '#000000', success: '#000000', error: '#000000', highlight: '#000000' }];
	for (let i = 0; i < 60; i++) sets.push({ accent: any(), ink: any(), success: any(), error: any(), highlight: any() });
	for (const base of sets) for (const [, dark] of MODES) {
		for (const r of readings(colours(base, dark))) assert.ok(r.ratio >= 4.5, `${r.text} on ${r.on}: ${r.ratio.toFixed(2)} with ${JSON.stringify(base)}`);
	}
});
test('the link preview uses the calculated colours', () => {
	const c = colours(BASE, false);
	for (const name of ['chart-1', 'chart-4', 'gold', 'paper'] as const) assert.ok(previewSvg().includes(c[name]), name);
});
