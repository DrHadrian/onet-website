/** Addresses inside the stats. */
export const profileUrl = (name: string): string => `/stats/players/${encodeURIComponent(name)}`;
/** A board; this week's is the one without a period in its address. */
export const boardUrl = (stat: string, period = 'week'): string => `/stats/leaderboards/${encodeURIComponent(stat)}${period === 'week' ? '' : `?period=${period}`}`;
export const headUrl = (uuid: string, size: number): string => `/heads/${uuid}/${size * 2}`;
