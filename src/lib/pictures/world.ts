/** A small landscape of blocks, drawn from numbers: the start page's stand-in until there are real pictures, and the link preview. */
export const WORLD = { width: 192, height: 84 };
export interface Shape { fill: 'sun' | 'light' | 'hill-1' | 'hill-2' | 'hill-3' | 'hill-4'; d: string }

/** Smooth noise that is the same every time. */
function noise(seed: number) {
	const at = (x: number, y: number) => {
		let n = Math.imul(x * 374761393 + y * 668265263 + seed * 1442695, 1274126177);
		n = (n ^ (n >>> 13)) >>> 0;
		return (Math.imul(n, 1103515245) >>> 0) / 4294967296;
	};
	const ease = (v: number) => v * v * (3 - 2 * v);
	return (x: number, y: number) => {
		const [left, top] = [Math.floor(x), Math.floor(y)];
		const [f, g] = [ease(x - left), ease(y - top)];
		const above = at(left, top) + (at(left + 1, top) - at(left, top)) * f;
		const below = at(left, top + 1) + (at(left + 1, top + 1) - at(left, top + 1)) * f;
		return above + (below - above) * g;
	};
}

/** From back to front; hill 1 is the nearest. */
const HILLS = [
	{ fill: 'hill-4', base: 40, height: 20, width: 34, seed: 3, trees: null },
	{ fill: 'hill-3', base: 50, height: 17, width: 22, seed: 9, trees: null },
	{ fill: 'hill-2', base: 60, height: 12, width: 16, seed: 21, trees: { every: 5, size: 1 } },
	{ fill: 'hill-1', base: 70, height: 7, width: 20, seed: 40, trees: { every: 7, size: 2 } }
] as const;

export function world(): Shape[] {
	const { width, height } = WORLD;
	const shapes: Shape[] = [{ fill: 'sun', d: 'M138 12h12v12h-12z' }];
	for (const hill of HILLS) {
		const n = noise(hill.seed);
		const tops: number[] = [];
		for (let x = 0; x < width; x += 2) tops.push(Math.round((hill.base - hill.height * (n(x / hill.width, 1) * 1.5 - 0.5) - 2 * n(x / 5, 7)) / 2) * 2);
		let d = `M0 ${height}${tops.map((y) => `V${y}h2`).join('')}V${height}Z`;
		const nearest = hill.fill === 'hill-1';
		if (hill.trees) {
			const k = hill.trees.size;
			for (let i = 3; i < tops.length - 3; i += hill.trees.every) {
				// The house stands between 52 and 66.
				if (n(i, 55) < 0.42 || (nearest && i > 52 && i < 66)) continue;
				d += `M${i * 2} ${tops[i] + 2}V${tops[i] - 4 * k}h${-2 * k}v${-3 * k}h${k}v${-2 * k}h${4 * k}v${2 * k}h${k}v${3 * k}h${-2 * k}V${tops[i] + 2}Z`;
			}
		}
		if (nearest) {
			const y = Math.min(...tops.slice(54, 64));
			d += `M108 ${height}V${y - 8}h2v-2h2v-2h2v-2h8v2h2v2h2v2h2V${height}Z`;
			shapes.push({ fill: hill.fill, d }, { fill: 'light', d: `M112 ${y - 5}h3v3h-3zM120 ${y - 5}h3v3h-3z` });
		} else shapes.push({ fill: hill.fill, d });
	}
	return shapes;
}
