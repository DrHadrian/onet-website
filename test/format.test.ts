import { test } from 'node:test';
import assert from 'node:assert/strict';
import { date, dateTime, integer, percent } from '../src/lib/format.ts';
import { distance, duration, hearts, idName, statValue } from '../src/lib/stats/values.ts';

const NBSP = '\u00a0';
const HOUR = 3_600_000;

test('numbers and dates follow the language, dates also the time zone', () => {
	assert.equal(integer(1_000_000, 'en'), '1,000,000');
	assert.equal(integer(1204.9, 'de'), '1.204', 'cut off, not rounded');
	assert.equal(percent(0.256, 'en'), '26%');
	const late = Date.UTC(2026, 2, 1, 23, 30); // already 2 March in Berlin
	assert.equal(date(late, 'en', 'Europe/Berlin'), '2 Mar 2026');
	assert.equal(date(late, 'de', 'Europe/Berlin'), '02.03.2026');
	assert.equal(date(late, 'en', 'UTC'), '1 Mar 2026');
	assert.equal(dateTime(late, 'de', 'Europe/Berlin'), '02.03.2026, 00:30');
});
test('durations show the two largest units, in the words of the game', () => {
	assert.equal(duration((12 * 24 + 4) * HOUR + 59 * 60_000, 'en'), '12d 4h');
	assert.equal(duration(5 * HOUR + 20 * 60_000, 'en'), '5h 20m');
	assert.equal(duration(72 * HOUR + 7 * 60_000, 'en'), '3d 7m');
	assert.equal(duration(500, 'en'), '0s');
	assert.equal(duration(-5, 'en'), '0s');
	assert.equal(duration((12 * 24 + 4) * HOUR, 'de'), `12${NBSP}T. 4${NBSP}Std.`);
});
test('distances in kilometres or blocks, damage in hearts', () => {
	assert.equal(distance(35_000, 'en', 'km'), `350${NBSP}m`);
	assert.equal(distance(123_450_000, 'en', 'km'), `1,234.5${NBSP}km`);
	assert.equal(distance(123_450_000, 'de', 'km'), `1.234,5${NBSP}km`);
	assert.equal(distance(1_234_599, 'en', 'blocks'), `12,345${NBSP}blocks`);
	assert.equal(distance(1_234_599, 'de', 'blocks'), `12.345${NBSP}Blöcke`);
	assert.equal(hearts(250, 'en'), `12.5${NBSP}hearts`);
	assert.equal(hearts(20, 'de'), `1${NBSP}Herzen`);
});
test('the unit of a stat decides how it is written', () => {
	assert.equal(statValue('count', 1204, 'de', 'km'), '1.204');
	assert.equal(statValue('milliseconds', HOUR, 'en', 'km'), '1h');
	assert.equal(statValue('centimetres', 100, 'en', 'blocks'), `1${NBSP}blocks`);
	assert.equal(statValue('tenths-of-half-hearts', 20, 'en', 'km'), `1${NBSP}hearts`);
});
test('ids lose their namespace', () => {
	assert.equal(idName('minecraft.cherry_grove'), 'Cherry grove');
	assert.equal(idName('deepslate_diamond_ore'), 'Deepslate diamond ore');
});
