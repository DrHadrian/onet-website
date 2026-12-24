/** Settings from the environment. Everything that isn't set is off and reported, never guessed. */
export interface Config {
	/** The public address, without a path; null while testing on one's own computer. */
	origin: string | null;
	/** Made-up data and the page with all parts of the kit (`npm run demo`). */
	demo: boolean;
}

export function readConfig(env: Record<string, string | undefined>): Config {
	/** An empty setting counts as not set. */
	const get = (name: string): string | null => (env[name] ?? '').trim() || null;
	const origin = get('ORIGIN');
	if (origin !== null && !/^https?:\/\/[^/]+\/?$/.test(origin)) throw new Error('ORIGIN must be an address without a path, like https://o-net.live');
	return { origin: origin === null ? null : new URL(origin).origin, demo: get('DEMO') === '1' };
}
