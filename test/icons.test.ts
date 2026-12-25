import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';

/** A zip file, every second entry compressed. */
function zip(files: Record<string, string>): Buffer {
	const [parts, directory]: [Buffer[], Buffer[]] = [[], []];
	let at = 0;
	Object.entries(files).forEach(([name, text], i) => {
		const method = i % 2 === 0 ? 8 : 0;
		const data = method === 8 ? deflateRawSync(text) : Buffer.from(text);
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(name.length, 26);
		const entry = Buffer.alloc(46);
		entry.writeUInt32LE(0x02014b50, 0);
		entry.writeUInt16LE(method, 10);
		entry.writeUInt32LE(data.length, 20);
		entry.writeUInt16LE(name.length, 28);
		entry.writeUInt32LE(at, 42);
		parts.push(local, Buffer.from(name), data);
		directory.push(entry, Buffer.from(name));
		at += 30 + name.length + data.length;
	});
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(Object.keys(files).length, 10);
	end.writeUInt32LE(at, 16);
	return Buffer.concat([...parts, ...directory, end]);
}

test('npm run icons takes item and block pictures out of the game file', () => {
	const folder = mkdtempSync(join(tmpdir(), 'onet-icons-'));
	const run = (...args: string[]) => spawnSync(process.execPath, ['scripts/icons.ts', ...args], { encoding: 'utf8' });
	try {
		const t = 'assets/minecraft/textures';
		writeFileSync(join(folder, 'client.jar'), zip({
			[`${t}/block/stone.png`]: 'stone', [`${t}/item/diamond.png`]: 'diamond', [`${t}/block/hopper.png`]: 'block', [`${t}/item/hopper.png`]: 'item',
			[`${t}/block/fire.png`]: 'strip', [`${t}/block/fire.png.mcmeta`]: '{}', [`${t}/entity/cow.png`]: 'cow', [`${t}/item/deep/er.png`]: 'x', 'readme.txt': 'x'
		}));
		const done = run(join(folder, 'client.jar'), join(folder, 'out'));
		assert.equal(done.status, 0, done.stderr);
		assert.deepEqual(readdirSync(join(folder, 'out')).sort(), ['diamond.png', 'hopper.png', 'stone.png'], 'animated ones, mobs and folders are left out');
		assert.equal(readFileSync(join(folder, 'out', 'hopper.png'), 'utf8'), 'item', 'the item wins over the block');
		assert.equal(readFileSync(join(folder, 'out', 'stone.png'), 'utf8'), 'stone');
		writeFileSync(join(folder, 'server.jar'), zip({ 'readme.txt': 'x' }));
		assert.match(run(join(folder, 'server.jar')).stderr, /is this the client jar/);
		writeFileSync(join(folder, 'text.jar'), 'not a zip');
		assert.match(run(join(folder, 'text.jar')).stderr, /not a zip/);
		assert.equal(run().status, 1);
	} finally { rmSync(folder, { recursive: true, force: true }); }
});
