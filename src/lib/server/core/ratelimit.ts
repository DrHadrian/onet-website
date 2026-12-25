/**
 * A small in-memory rate limit (per website process): at most `max` hits per key in `window`
 * milliseconds. Used for logins, searches, uploads, changes and refused requests.
 */
export class RateLimit {
	private readonly hits = new Map<string, number[]>();
	private readonly max: number;
	private readonly window: number;
	private lastSweep = 0;

	constructor(max: number, window: number) {
		this.max = max;
		this.window = window;
	}

	/** Counts a hit; false when the key is over the limit. */
	hit(key: string, now: number): boolean {
		this.sweep(now);
		const recent = (this.hits.get(key) ?? []).filter((at) => now - at < this.window);
		if (recent.length >= this.max) {
			this.hits.set(key, recent);
			return false;
		}
		recent.push(now);
		this.hits.set(key, recent);
		return true;
	}

	private sweep(now: number): void {
		if (now - this.lastSweep < this.window) {
			return;
		}
		this.lastSweep = now;
		for (const [key, times] of this.hits) {
			if (times.every((at) => now - at >= this.window)) {
				this.hits.delete(key);
			}
		}
	}
}
