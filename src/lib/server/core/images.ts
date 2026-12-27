/**
 * Uploaded pictures of one area. Every picture is decoded and written again as WebP: location data, hidden content
 * and anything that isn't really a picture never reaches the disk. File names are our own ids.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

export const MAX_UPLOAD = 8 * 1024 * 1024;
const FORMATS = new Set(['jpeg', 'png', 'webp']);
const ID = /^[0-9a-f-]{36}$/;

/** In the same form as a random one. */
const idOf = (data: Buffer): string => createHash('sha256').update(data).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');

export class Images {
	private readonly folder: string;
	constructor(dataDir: string, folder: string) { this.folder = resolve(dataDir, folder); }

	private path(id: string): string {
		if (!ID.test(id)) throw new Error('not an image id');
		return join(this.folder, `${id}.webp`);
	}

	/** Stores a picture; null when it isn't one we accept. Without an `id` it gets one made from what is stored, so the same file is the same picture. */
	async save(given: string | null, input: Uint8Array): Promise<{ id: string; width: number; height: number; bytes: number } | null> {
		if (input.length === 0 || input.length > MAX_UPLOAD) return null;
		try {
			const image = sharp(input, { limitInputPixels: 60_000_000, failOn: 'error', pages: 1 });
			if (!FORMATS.has((await image.metadata()).format ?? '')) return null;
			const { data, info } = await image.rotate().resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
			await mkdir(this.folder, { recursive: true });
			const id = given ?? idOf(data);
			// Written next to it first: a full disk or a crash must not leave half a picture under an id that comes again.
			const part = `${this.path(id)}.part`;
			try {
				await writeFile(part, data);
				await rename(part, this.path(id));
			} catch (error) {
				await rm(part, { force: true });
				throw error;
			}
			return { id, width: info.width, height: info.height, bytes: data.length };
		} catch (error) {
			if (['ENOSPC', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
			return null;
		}
	}

	async read(id: string): Promise<Buffer | null> {
		return ID.test(id) ? readFile(this.path(id)).catch(() => null) : null;
	}

	async remove(id: string): Promise<void> {
		await rm(this.path(id), { force: true });
	}
}
