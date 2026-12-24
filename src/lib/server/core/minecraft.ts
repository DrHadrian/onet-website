/** Looks up a Minecraft name. "unknown" (no such account) and "unreachable" (try later) are different answers. */
export type Lookup = { state: 'found'; uuid: string; name: string } | { state: 'unknown' } | { state: 'unreachable' };

export async function lookup(base: string, name: string): Promise<Lookup> {
	try {
		const response = await fetch(`${base}/${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(6_000), headers: { accept: 'application/json' } });
		if (response.status === 404 || response.status === 204) return { state: 'unknown' };
		if (!response.ok) return { state: 'unreachable' };
		const body = await response.json() as { id?: unknown; name?: unknown };
		if (typeof body.id !== 'string' || !/^[0-9a-f]{32}$/i.test(body.id) || typeof body.name !== 'string') return { state: 'unreachable' };
		const uuid = body.id.toLowerCase().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
		return { state: 'found', uuid, name: body.name.slice(0, 16) };
	} catch {
		return { state: 'unreachable' };
	}
}
