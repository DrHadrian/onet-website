/** Players' builds in the main menu of the modpack: which one shows now, and the JPEGs the menu can read (docs/api.md). */
import { createHash } from 'node:crypto';
import sharp from 'sharp';

const HOUR = 3_600_000;
const hash = (text: string): string => createHash('sha256').update(text).digest('hex');

/** A picture's name in its public address. It can't be turned back, so nobody finds the uncropped original with it. */
export const addressOf = (picture: string): string => hash(`menu-picture:${picture}`).slice(0, 32);

/**
 * The entry of this hour. A round has as many hours as there are entries and shows each of them once, in an order that is
 * shuffled anew for every round: whoever always plays at the same time doesn't always see the same one. Nothing is saved.
 */
export function chosen<T extends { picture: string }>(entries: T[], now: number): T | null {
	if (entries.length === 0) return null;
	const hour = Math.floor(now / HOUR);
	const round = Math.floor(hour / entries.length);
	const order = new Map(entries.map((entry) => [entry, hash(`${round}:${entry.picture}`)]));
	return [...entries].sort((a, b) => (order.get(a)! < order.get(b)! ? -1 : 1))[hour % entries.length];
}

/** The JPEGs, only in memory: made at the first request and dropped when their entry goes. */
export class MenuPictures {
	private readonly made = new Map<string, Promise<Buffer | null>>();
	private readonly read: (picture: string) => Promise<Buffer | null>;
	constructor(read: (picture: string) => Promise<Buffer | null>) { this.read = read; }
	get size(): number { return this.made.size; }

	/** Null when the file is missing or broken; the next request tries again. */
	get(picture: string): Promise<Buffer | null> {
		const before = this.made.get(picture);
		if (before !== undefined) return before;
		const jpeg = this.make(picture).then((result) => {
			if (result === null && this.made.get(picture) === jpeg) this.made.delete(picture);
			return result;
		});
		this.made.set(picture, jpeg);
		return jpeg;
	}

	private async make(picture: string): Promise<Buffer | null> {
		try {
			const original = await this.read(picture);
			return original && await sharp(original).resize(1920, 1080, { fit: 'cover' }).jpeg({ quality: 85 }).toBuffer();
		} catch (error) {
			console.error('Could not make a picture for the menu:', String(error));
			return null;
		}
	}

	/** Drops all but these. */
	keep(pictures: string[]): void {
		for (const picture of this.made.keys()) if (!pictures.includes(picture)) this.made.delete(picture);
	}
}
