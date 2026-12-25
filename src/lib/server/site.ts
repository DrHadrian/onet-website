/**
 * Puts the website together: the core, then every area on top of it. The only place that knows all of them.
 * An area that can't start is off; the others keep working.
 */
import { Applications, type Push } from './applications/index.ts';
import type { User } from './core/accounts.ts';
import { Content, fallback, type Published } from './content/index.ts';
import { Env, type Config } from './core/config.ts';
import { Core, type Area } from './core/core.ts';
import { Refused } from './core/errors.ts';
import { Stats } from './stats/index.ts';

export interface Options {
	now?: () => number;
	/** Where the areas read their own settings. */
	env?: Record<string, string | undefined>;
	/** Instead of Firebase, for tests. */
	push?: Push;
}

export class Site {
	readonly core: Core;
	/** Areas that couldn't start, with the reason. */
	readonly broken: Record<string, string> = {};
	stats: Stats | null = null;
	applications: Applications | null = null;

	content: Content | null = null;

	private constructor(core: Core) { this.core = core; }

	static async open(config: Config, { now, env: given = process.env, push }: Options = {}): Promise<Site> {
		const env = new Env(given);
		const site = new Site(await Core.open(config, now));
		site.stats = await site.add('stats', (core) => Stats.open(core, env));
		site.applications = await site.add('applications', (core) => Applications.open(core, env, push));
		site.content = await site.add('content', Content.open);
		return site;
	}

	private async add<T extends Area>(name: string, open: (core: Core) => Promise<T>): Promise<T | null> {
		try {
			const area = await open(this.core);
			this.core.areas.push(area);
			return area;
		} catch (error) {
			this.broken[name] = error instanceof Error ? error.message : String(error);
			console.error(`The area "${name}" could not start, the others go on:`, this.broken[name]);
			this.core.areas.unshift(standIn(name));
			return null;
		}
	}

	/** Heads are only fetched for players the visitor can see on this site anyway. */
	async showsHead(uuid: string, visitor: User | null): Promise<boolean> {
		if (visitor !== null && await this.core.players.owner(uuid) === visitor.id) return true;
		for (const area of this.core.areas) if (await area.showsHead?.(uuid, visitor)) return true;
		return false;
	}
}

/** While an area is off, nobody is forgotten halfway and no download lacks a part without saying so. */
function standIn(name: string): Area {
	const off = async (): Promise<never> => { throw new Refused('incomplete'); };
	return { name, exportOf: off, forget: off, needs: async () => true };
}

// ---------------------------------------------------------------- the one site of this process

/** After a failed start, the next try waits this long, so visitors don't queue at a database that is down. */
const RETRY = 5_000;
let current: Promise<Site> | null = null;
let failed: { at: number; error: unknown } | null = null;
let stopping = false;

export function site(config: Config): Promise<Site> {
	if (failed !== null && Date.now() - failed.at < RETRY) return Promise.reject(failed.error);
	current ??= Site.open(config).then((open) => { failed = null; work(open); return open; }, (error: unknown) => {
		console.error('The website could not start yet:', error instanceof Error ? error.message : error);
		failed = { at: Date.now(), error };
		current = null;
		throw error;
	});
	return current;
}

/** The texts for a page. Always there, also while the database or the area is away. */
export const published = (site: Site | null, config: Config, previewFor: User | null = null): Promise<Published> => site?.content?.published(previewFor) ?? Promise.resolve(fallback(config.timeZone));

/** Runs `task` again and again, never twice at the same time; an error never ends the loop. */
function loop(name: string, every: number, task: () => Promise<unknown>): void {
	const run = async () => {
		if (stopping) return;
		try { await task(); } catch (error) { if (!stopping) console.error(`${name} failed:`, error); }
		setTimeout(run, every).unref();
	};
	setTimeout(run, 1000).unref();
}

function work(open: Site): void {
	loop('Sending messages', 2_000, () => open.core.jobs.work());
	loop('Reminders', 30_000, async () => open.applications?.remind());
	loop('Tidying up', 3_600_000, () => open.core.tidy());
}

/** Open database connections keep the process alive: without this a restart hangs until it is killed. */
export function closeOnShutdown(): void {
	process.once('sveltekit:shutdown', () => {
		stopping = true;
		(current ?? Promise.resolve(null)).then((open) => open?.core.db.close(), () => undefined)
			.catch((error: unknown) => console.error('Closing the database failed:', error)).finally(() => process.exit(0));
	});
}
