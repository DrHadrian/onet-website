/** The day at `at` on a clock in `timeZone`, like 2027-03-01. */
export const dayIn = (at: number, timeZone: string): string => new Intl.DateTimeFormat('en-CA', { timeZone }).format(at);

/** "2027-03-01T18:00" on a clock in `timeZone`, as milliseconds since 1970. Knows summer time. */
export function momentIn(local: string, timeZone: string): number {
	const asUtc = Date.parse(`${local}:00Z`);
	/** What a clock in the zone shows at `at`, read as if it were UTC. */
	const shown = (at: number): number => {
		const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map((x) => [x.type, x.value]));
		return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
	};
	const first = asUtc - (shown(asUtc) - asUtc);
	// Twice, because the offset may be another one at the corrected time (the night the clocks change).
	return first - (shown(first) - asUtc);
}
