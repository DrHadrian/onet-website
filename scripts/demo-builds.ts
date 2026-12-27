/** Three made-up "builds" for the modpack's menu in the demo: the drawn landscape in different light. */
import sharp from 'sharp';
import colours from '../src/lib/kit/colours.json' with { type: 'json' };
import { WORLD, world, type Shape } from '../src/lib/pictures/world.ts';

const [WIDTH, HEIGHT] = [1920, 1080];
const { light, dark } = colours;
type Fill = Record<Shape['fill'], string>;
/** The sky, the sun and the windows, and the hills from near to far. */
const view = (sky: string, sun: string, ...[a, b, c, d]: string[]): { sky: string; fill: Fill } => ({ sky, fill: { sun, light: sun, 'hill-1': a, 'hill-2': b, 'hill-3': c, 'hill-4': d } });
const VIEWS = [
	view(light['paper-3'], light.gold, light['chart-1'], light['chart-2'], light['chart-3'], light['chart-4']),
	view(dark['paper-3'], dark.gold, dark.paper, dark['chart-1'], dark['chart-2'], dark['chart-3']),
	view(light['chart-4'], light.gold, light.ink, light['ink-2'], light['chart-1'], light['chart-2'])
];

export const builds = (): Promise<Buffer>[] => VIEWS.map(({ sky, fill }) => {
	const scale = WIDTH / WORLD.width;
	const shapes = world().map((s) => `<path fill="${fill[s.fill]}" d="${s.d}"/>`).join('');
	return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><rect width="${WIDTH}" height="${HEIGHT}" fill="${sky}"/><g transform="translate(0 ${HEIGHT - WORLD.height * scale}) scale(${scale})" shape-rendering="crispEdges">${shapes}</g></svg>`)).png().toBuffer();
});
