/** Item and block icons from the game files (`npm run icons`). Only those that are there are shown, so no page has a broken picture. */
import { readdir } from 'node:fs/promises';

/** The built site serves what was there when it was built; the development server takes them from static. */
const FOLDERS = ['build/client/icons', 'static/icons'];
let found: { at: number; ids: Set<string> } | null = null;

export async function icons(): Promise<Set<string>> {
	if (found !== null && Date.now() - found.at < 60_000) return found.ids;
	let ids: string[] = [];
	for (const folder of FOLDERS) {
		if (ids.length === 0) ids = (await readdir(folder).catch(() => [])).filter((file) => file.endsWith('.png')).map((file) => file.slice(0, -4));
	}
	found = { at: Date.now(), ids: new Set(ids) };
	return found.ids;
}
