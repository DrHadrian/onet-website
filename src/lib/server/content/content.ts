/** The texts and pictures staff edit: read by every page, changed in /staff/content, with a history to go back to. */
import { randomUUID } from 'node:crypto';
import { hasContent, isPart, isSwitched, PART_IDS, picturesIn, readPart, type Part, type PartId, type Player, type Switched } from '../../content.ts';
import { momentIn } from '../../zone.ts';
import { need, type User } from '../core/accounts.ts';
import type { Area, Core, Health } from '../core/core.ts';
import { Refused } from '../core/errors.ts';
import { Images } from '../core/images.ts';
import { lookup } from '../core/minecraft.ts';
import { lock, migrate, named, upsert, type Schema } from '../core/schema.ts';
import { DEFAULTS, OFF } from './defaults.ts';

const DAY = 86_400_000;
const YEAR = 365 * DAY;
/** Another process may have saved something; the own one forgets at once. */
const FRESH = 30_000;
const MOST_PICTURES = 500;

const NAMES = ['parts', 'history', 'drafts', 'pictures'] as const;
const schema: Schema<(typeof NAMES)[number]> = {
	version: 1,
	tables: ({ id, big, user }) => ({
		parts: `id VARCHAR(20) NOT NULL PRIMARY KEY, value ${big} NOT NULL, shown INTEGER NOT NULL, version INTEGER NOT NULL, changed BIGINT NOT NULL, user_name VARCHAR(64) NOT NULL`,
		history: `id ${id}, part VARCHAR(20) NOT NULL, value ${big} NOT NULL, at BIGINT NOT NULL, user_name VARCHAR(64) NOT NULL`,
		drafts: `part VARCHAR(20) NOT NULL, user_id ${user}, value ${big} NOT NULL, at BIGINT NOT NULL, PRIMARY KEY (part, user_id)`,
		pictures: `id VARCHAR(36) NOT NULL PRIMARY KEY, width INTEGER NOT NULL, height INTEGER NOT NULL, created BIGINT NOT NULL`
	}),
	indexes: [['history', 'part, id'], ['history', 'at']]
};

export interface Stored<Id extends PartId = PartId> { value: Part<Id>; shown: boolean; version: number; changed: number | null; by: string | null }
type All = { [Id in PartId]: Stored<Id> };
export interface Launch { /** Planned, or null. */ at: number | null; stopped: boolean; open: boolean; discord: string; address: string }
/** What pages get: the texts, which front page parts to show, and the launch. */
export interface Published { parts: { [Id in PartId]: Part<Id> }; shown: Switched[]; launch: Launch; rulesChanged: number | null; sizes: Record<string, { width: number; height: number }> }

const initial = (): All => Object.fromEntries(PART_IDS.map((id) => [id, { value: DEFAULTS[id], shown: !OFF.has(id), version: 0, changed: null, by: null }])) as unknown as All;

export class Content implements Area {
	readonly name = 'content';
	private readonly core: Core;
	private readonly t: Record<(typeof NAMES)[number], string>;
	private readonly images: Images;
	private last: { at: number; parts: All; sizes: Published['sizes'] } | null = null;
	private changes = 0;

	private constructor(core: Core) {
		this.core = core;
		this.t = named(core.config.database.prefix, 'content', NAMES);
		this.images = new Images(core.config.dataDir, 'content');
		core.jobs.handle('content.player', async (job) => this.findPlayer(String(job.payload.name)));
	}

	static async open(core: Core): Promise<Content> {
		const content = new Content(core);
		await migrate(core.db, core.config.database.prefix, 'content', schema, content.t);
		return content;
	}

	// ------------------------------------------------------------ reading

	/** What was read before a change must not be kept after it. */
	private changed(): void {
		this.changes++;
		this.last = null;
	}
	private async all(): Promise<{ parts: All; sizes: Published['sizes'] }> {
		const now = this.core.now();
		if (this.last !== null && Math.abs(now - this.last.at) < FRESH) return this.last;
		const { changes } = this;
		try {
			const parts = initial() as unknown as Record<PartId, Stored>;
			for (const row of await this.core.db.all<{ id: string; value: string; shown: number; version: number; changed: number; user_name: string }>(`SELECT * FROM ${this.t.parts}`)) {
				// Read again through the current shape: a field added later is there, a removed one is gone.
				if (isPart(row.id)) parts[row.id] = { value: Number(row.version) === 0 ? DEFAULTS[row.id] : readPart(row.id, JSON.parse(row.value)).value, shown: Number(row.shown) === 1, version: Number(row.version), changed: Number(row.changed), by: row.user_name };
			}
			const sizes = Object.fromEntries((await this.core.db.all<{ id: string; width: number; height: number }>(`SELECT id, width, height FROM ${this.t.pictures}`)).map((p) => [p.id, { width: Number(p.width), height: Number(p.height) }]));
			const read = { at: now, parts: parts as unknown as All, sizes };
			if (this.changes === changes) this.last = read;
			return read;
		} catch (error) {
			console.error('Could not read the content, showing the last one:', String(error));
			return this.last ?? { parts: initial(), sizes: {} };
		}
	}

	/** Everything the pages show. With `previewFor`, that person's unsaved changes on top. */
	async published(previewFor: User | null = null): Promise<Published> {
		const { parts, sizes } = await this.all();
		const values = Object.fromEntries(PART_IDS.map((id) => [id, parts[id].value])) as unknown as Record<PartId, Part>;
		if (previewFor !== null && previewFor.rights.includes('content')) {
			for (const row of await this.core.db.all<{ part: string; value: string }>(`SELECT part, value FROM ${this.t.drafts} WHERE user_id = ?`, [previewFor.id])) if (isPart(row.part)) values[row.part] = readPart(row.part, JSON.parse(row.value)).value;
		}
		return publish(values, (id) => parts[id].shown, { sizes, rulesChanged: parts.rules.changed, now: this.core.now(), timeZone: this.core.config.timeZone });
	}

	async health(): Promise<Health[]> { return [{ name: 'invite', state: (await this.published()).launch.discord === '' ? 'off' : 'ok' }]; }

	// ------------------------------------------------------------ editing

	/** Everything for the editor. */
	async parts(user: User): Promise<Record<PartId, Stored & { empty: boolean }>> {
		need(user, 'content');
		const { parts } = await this.all();
		return Object.fromEntries(PART_IDS.map((id) => [id, { ...parts[id], empty: !hasContent(id, parts[id].value) }])) as Record<PartId, Stored & { empty: boolean }>;
	}

	/** Saves a part. `version` is the one the editor started from, so two people never overwrite each other. */
	async save(user: User, id: PartId, version: number, input: unknown): Promise<void> {
		need(user, 'content');
		const { value, problems } = readPart(id, input);
		if (Object.keys(problems).length > 0) throw new Refused('invalid', problems);
		await this.nameHeads(id, value);
		const known = await this.core.db.all<{ id: string }>(`SELECT id FROM ${this.t.pictures}`);
		if (picturesIn(id, value).some((p) => !known.some((k) => k.id === p))) throw new Refused('picture');
		await this.write(user, id, version, value, 'content.saved');
	}

	private async write(user: User, id: PartId, version: number | null, value: Part, action: string): Promise<void> {
		const now = this.core.now();
		await this.core.db.tx(async (db) => {
			const row = await db.get<{ version: number; shown: number; value: string; changed: number; user_name: string }>(`SELECT * FROM ${this.t.parts} WHERE id = ?${lock(db)}`, [id]);
			const current = Number(row?.version ?? 0);
			if (version !== null && current !== version) throw new Refused('conflict');
			await db.run(upsert(db, this.t.parts, ['id', 'value', 'shown', 'version', 'changed', 'user_name'], ['id']), [id, JSON.stringify(value), row === undefined ? (OFF.has(id) ? 0 : 1) : Number(row.shown), current + 1, now, user.name]);
			await db.run(`INSERT INTO ${this.t.history} (part, value, at, user_name) VALUES (?, ?, ?, ?)`, [id, JSON.stringify(value), now, user.name]);
			await db.run(`DELETE FROM ${this.t.drafts} WHERE part = ? AND user_id = ?`, [id, user.id]);
			await this.core.log(db, user, action, id);
		});
		this.changed();
	}

	async show(user: User, id: PartId, on: boolean): Promise<void> {
		need(user, 'content');
		// `launch` is no part of the front page; switched off means the launch is stopped.
		if (!isSwitched(id) && id !== 'launch') throw new Refused('invalid');
		await this.core.db.tx(async (db) => {
			if ((await db.run(`UPDATE ${this.t.parts} SET shown = ? WHERE id = ?`, [on ? 1 : 0, id])).changes === 0) {
				// Never saved: version 0 keeps following the texts that come with the site.
				await db.run(upsert(db, this.t.parts, ['id', 'value', 'shown', 'version', 'changed', 'user_name'], ['id']), [id, JSON.stringify(DEFAULTS[id]), on ? 1 : 0, 0, this.core.now(), user.name]);
			}
			await this.core.log(db, user, on ? 'content.on' : 'content.off', id);
		});
		this.changed();
	}

	/** Keeps unsaved changes for the preview, only for this person. */
	async draft(user: User, id: PartId, input: unknown): Promise<void> {
		need(user, 'content');
		await this.core.db.run(upsert(this.core.db, this.t.drafts, ['part', 'user_id', 'value', 'at'], ['part', 'user_id']), [id, user.id, JSON.stringify(readPart(id, input).value), this.core.now()]);
	}
	/** What this person last previewed but didn't save. */
	async draftOf(user: User, id: PartId): Promise<Part | null> {
		const row = await this.core.db.get<{ value: string }>(`SELECT value FROM ${this.t.drafts} WHERE part = ? AND user_id = ?`, [id, user.id]);
		return row === undefined ? null : readPart(id, JSON.parse(row.value)).value;
	}
	async dropDraft(user: User, id: PartId): Promise<void> {
		await this.core.db.run(`DELETE FROM ${this.t.drafts} WHERE part = ? AND user_id = ?`, [id, user.id]);
	}

	/** Earlier versions, newest first; the first one is what the site shows now. */
	async history(user: User, id: PartId): Promise<{ id: number; at: number; by: string }[]> {
		need(user, 'content');
		return (await this.core.db.all<{ id: number; at: number; user_name: string }>(`SELECT id, at, user_name FROM ${this.t.history} WHERE part = ? ORDER BY id DESC LIMIT 30`, [id])).map((h) => ({ id: Number(h.id), at: Number(h.at), by: h.user_name }));
	}

	/** Brings an earlier version back, as a new one. */
	async bringBack(user: User, id: PartId, entry: number): Promise<void> {
		need(user, 'content');
		const row = await this.core.db.get<{ value: string }>(`SELECT value FROM ${this.t.history} WHERE id = ? AND part = ?`, [entry, id]);
		if (row === undefined) throw new Refused('not-found');
		await this.write(user, id, null, readPart(id, JSON.parse(row.value)).value, 'content.back');
	}

	// ------------------------------------------------------------ pictures and heads

	async addPicture(user: User, input: Uint8Array): Promise<{ id: string; width: number; height: number }> {
		need(user, 'content');
		const count = await this.core.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${this.t.pictures}`);
		if (Number(count?.n) >= MOST_PICTURES) throw new Refused('too-many');
		const id = randomUUID();
		const saved = await this.images.save(id, input);
		if (saved === null) throw new Refused('picture');
		await this.core.db.run(`INSERT INTO ${this.t.pictures} (id, width, height, created) VALUES (?, ?, ?, ?)`, [id, saved.width, saved.height, this.core.now()]);
		this.changed();
		return { id, width: saved.width, height: saved.height };
	}
	picture(id: string): Promise<Buffer | null> { return this.images.read(id); }

	/** Looks up the accounts behind the names of the team. A wrong name is refused; when Mojang is away, a job tries later. */
	private async nameHeads(id: PartId, value: Part): Promise<void> {
		if (id !== 'team') return;
		const before = (await this.all()).parts.team.value.items;
		for (const [i, { player }] of (value as Part<'team'>).items.entries()) {
			const known = before.find((b) => b.player.name === player.name && b.player.uuid !== null);
			player.uuid = known?.player.uuid ?? null;
			if (known !== undefined) continue;
			const found = await lookup(this.core.config.mojang, player.name);
			if (found.state === 'unknown') throw new Refused('invalid', { [`items.${i}.player`]: 'player' });
			if (found.state === 'found') Object.assign(player, { name: found.name, uuid: found.uuid } satisfies Player);
			else await this.core.jobs.add(this.core.db, 'content.player', null, { name: player.name }, this.core.now() + 5 * 60_000);
		}
	}
	private async findPlayer(name: string): Promise<void> {
		const found = await lookup(this.core.config.mojang, name);
		if (found.state === 'unreachable') throw new Error('Mojang is not reachable');
		if (found.state === 'unknown') return;
		await this.core.db.tx(async (db) => {
			const row = await db.get<{ value: string }>(`SELECT value FROM ${this.t.parts} WHERE id = 'team'${lock(db)}`);
			if (row === undefined) return;
			const team = readPart('team', JSON.parse(row.value)).value as Part<'team'>;
			for (const { player } of team.items) if (player.name === name) Object.assign(player, { name: found.name, uuid: found.uuid });
			await db.run(`UPDATE ${this.t.parts} SET value = ? WHERE id = 'team'`, [JSON.stringify(team)]);
		});
		this.changed();
	}
	async showsHead(uuid: string): Promise<boolean> {
		return (await this.all()).parts.team.value.items.some((m) => m.player.uuid === uuid);
	}

	// ------------------------------------------------------------ keeping it small

	async forget(userId: string): Promise<void> {
		await this.core.db.run(`DELETE FROM ${this.t.drafts} WHERE user_id = ?`, [userId]);
	}

	async tidy(): Promise<void> {
		const { db } = this.core;
		const now = this.core.now();
		await db.run(`DELETE FROM ${this.t.drafts} WHERE at < ?`, [now - DAY]);
		await db.run(`DELETE FROM ${this.t.history} WHERE at < ? AND id NOT IN (SELECT newest FROM (SELECT MAX(id) AS newest FROM ${this.t.history} GROUP BY part) AS keep)`, [now - YEAR]);
		// Pictures nothing uses any more, neither now nor in the history nor in someone's preview.
		const used = new Set<string>();
		for (const [table, column] of [[this.t.parts, 'id'], [this.t.history, 'part'], [this.t.drafts, 'part']]) {
			for (const row of await db.all<{ part: string; value: string }>(`SELECT ${column} AS part, value FROM ${table}`)) if (isPart(row.part)) for (const id of picturesIn(row.part, readPart(row.part, JSON.parse(row.value)).value)) used.add(id);
		}
		for (const { id } of await db.all<{ id: string }>(`SELECT id FROM ${this.t.pictures} WHERE created < ?`, [now - DAY])) {
			if (used.has(id)) continue;
			await db.run(`DELETE FROM ${this.t.pictures} WHERE id = ?`, [id]);
			await this.images.remove(id);
		}
	}
}

interface Around { sizes: Published['sizes']; rulesChanged: number | null; now: number; timeZone: string }
function publish(values: Record<PartId, Part>, shown: (id: PartId) => boolean, { sizes, rulesChanged, now, timeZone }: Around): Published {
	const parts = values as unknown as Published['parts'];
	const at = parts.launch.at === '' ? null : momentIn(parts.launch.at, timeZone);
	const stopped = !shown('launch');
	return {
		parts, sizes, rulesChanged, shown: PART_IDS.filter(isSwitched).filter((id) => shown(id) && hasContent(id, values[id])),
		launch: { at, stopped, open: at !== null && !stopped && now >= at, discord: parts.launch.discord, address: parts.launch.address }
	};
}

/** What the pages show while the database is away and nothing was read before. */
export const fallback = (timeZone: string): Published => publish(DEFAULTS as unknown as Record<PartId, Part>, (id) => !OFF.has(id), { sizes: {}, rulesChanged: null, now: Date.now(), timeZone });
