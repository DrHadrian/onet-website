/**
 * Copies item and block pictures from a Minecraft client jar into static/icons/<id>.png, so the full lists on a profile show
 * an icon next to each entry. Build the site afterwards.
 *
 *   npm run icons -- ~/.minecraft/versions/<version>/<version>.jar [other folder]
 *
 * The pictures are Mojang's: they come from your own copy of the game and are not part of this repository. Item pictures win over
 * block pictures of the same name; animated ones (with a .mcmeta file) are skipped, because they are strips of frames.
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';

const [jarArg, outArg] = process.argv.slice(2);
if (jarArg === undefined) {
	console.error('Usage: npm run icons -- <path to the Minecraft client jar> [out dir]');
	process.exit(1);
}
const jar = readFileSync(resolve(jarArg.replace(/^~(?=$|[\\/])/, homedir())));
const out = resolve(outArg ?? 'static/icons');

interface Entry { method: number; size: number; local: number }

/** The entries of a zip file by name. */
function entries(buf: Buffer): Map<string, Entry> {
	// End of central directory: signature 0x06054b50 within the last 64 KiB.
	let eocd = -1;
	for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
		if (buf.readUInt32LE(i) === 0x06054b50) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new Error('not a zip/jar file');
	const count = buf.readUInt16LE(eocd + 10);
	let p = buf.readUInt32LE(eocd + 16);
	const list = new Map<string, Entry>();
	for (let n = 0; n < count; n++) {
		if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('broken central directory');
		const method = buf.readUInt16LE(p + 10);
		const size = buf.readUInt32LE(p + 20);
		const nameLength = buf.readUInt16LE(p + 28);
		const extraLength = buf.readUInt16LE(p + 30);
		const commentLength = buf.readUInt16LE(p + 32);
		const local = buf.readUInt32LE(p + 42);
		const name = buf.toString('utf8', p + 46, p + 46 + nameLength);
		list.set(name, { method, size, local });
		p += 46 + nameLength + extraLength + commentLength;
	}
	return list;
}

function read(buf: Buffer, entry: Entry): Buffer {
	const nameLength = buf.readUInt16LE(entry.local + 26);
	const extraLength = buf.readUInt16LE(entry.local + 28);
	const start = entry.local + 30 + nameLength + extraLength;
	const data = buf.subarray(start, start + entry.size);
	if (entry.method === 0) return data;
	if (entry.method === 8) return inflateRawSync(data);
	throw new Error(`unsupported compression ${entry.method}`);
}

const all = entries(jar);
const icons = new Map<string, Entry>();
for (const folder of ['block', 'item']) {
	// items second, so they replace a block texture of the same name
	const prefix = `assets/minecraft/textures/${folder}/`;
	for (const [name, entry] of all) {
		if (!name.startsWith(prefix) || !name.endsWith('.png')) continue;
		const id = name.slice(prefix.length, -4);
		if (id.includes('/') || all.has(`${name}.mcmeta`)) continue;
		icons.set(id, entry);
	}
}
if (icons.size === 0) throw new Error('no textures found: is this the client jar (not the server jar)?');
mkdirSync(out, { recursive: true });
for (const [id, entry] of icons) writeFileSync(join(out, `${id}.png`), read(jar, entry));
console.log(`Wrote ${icons.size} icons to ${out}`);
