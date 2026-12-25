/** The picture chat apps show for a link to us: the world and the logo, in today's colours. */
import sharp from 'sharp';
import colours from '../../kit/colours.json' with { type: 'json' };
import { LOGO, LOGO_BOX, LOGO_COLOURS } from '../../kit/logo.ts';
import { WORLD, world, type Shape } from '../../pictures/world.ts';

const { light } = colours;
const FILL: Record<Shape['fill'], string> = { sun: light.gold, light: light.gold, 'hill-1': light['chart-1'], 'hill-2': light['chart-2'], 'hill-3': light['chart-3'], 'hill-4': light['chart-4'] };

export function previewSvg(): string {
	const scale = 1200 / WORLD.width;
	const path = (fill: string, d: string) => `<path fill="${fill}" d="${d}"/>`;
	const [x, y, w, h] = LOGO_BOX.split(' ').map(Number);
	const size = 460 / w;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="${light['paper-3']}"/>
<g transform="translate(0 ${630 - WORLD.height * scale}) scale(${scale})" shape-rendering="crispEdges">${world().map((s) => path(FILL[s.fill], s.d)).join('')}</g>
<rect width="${460 + 128}" height="${Math.round(h * size) + 96}" fill="${light.paper}"/>
<g transform="translate(64 48) scale(${size}) translate(${-x} ${-y})" fill-rule="evenodd">${path(LOGO_COLOURS.o, LOGO.o)}${path(LOGO_COLOURS.leaf, LOGO.leaf)}${path(LOGO_COLOURS.letters.light, LOGO.dash + LOGO.n + LOGO.e + LOGO.t)}</g></svg>`;
}

let made: Promise<Buffer> | null = null;
export const preview = (): Promise<Buffer> => (made ??= sharp(Buffer.from(previewSvg())).png({ palette: true }).toBuffer());
