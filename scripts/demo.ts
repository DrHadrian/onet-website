/** Starts the built site with made-up data, to click through: `npm run build`, then `npm run demo`. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

if (!existsSync('build/index.js')) {
	console.error('Build the site first: npm run build');
	process.exit(1);
}
const env = { ...process.env, ORIGIN: 'http://localhost:3000', HOST: '127.0.0.1', PORT: '3000', DEMO: '1' };
const site = spawn(process.execPath, ['start.mjs'], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => site.kill());
site.on('exit', (code) => process.exit(code ?? 0));
console.log('Open http://localhost:3000. All parts of the kit are at http://localhost:3000/kit.');
