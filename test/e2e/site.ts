/**
 * The built site in a real browser, for all browser tests. Needs `npm run build` and Chrome (CHROME_PATH, or the usual place).
 * Set SHOTS=folder to keep pictures.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core';

const CHROMES = ['/usr/bin/google-chrome', '/usr/bin/chromium', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];

/** Said at every start of a test: Node's note about SQLite, and settings these tests leave out on purpose. */
const EXPECTED = /ExperimentalWarning: SQLite|trace-warnings|(DISCORD_CLIENT_ID|OWNER_IDS|OSTATS_SECRET) is not set/;

export class Site {
	readonly base: string;
	/** Script errors, refused content and unexpected lines in the server's log. A test run must end without any. */
	readonly problems: string[] = [];
	private readonly port: number;
	private readonly env: Record<string, string>;
	private server: ChildProcess | null = null;
	private browser: Browser | null = null;
	private log = '';

	constructor(port: number, env: Record<string, string> = {}) {
		this.port = port;
		this.base = `http://localhost:${port}`;
		this.env = env;
	}

	async start(): Promise<void> {
		this.server = spawn(process.execPath, ['start.mjs'], { env: { PATH: process.env.PATH, PORT: String(this.port), HOST: '127.0.0.1', ORIGIN: this.base, ...this.env } });
		this.server.stdout!.on('data', (d) => { this.log += String(d); });
		this.server.stderr!.on('data', (d) => { this.log += String(d); this.problems.push(...String(d).split('\n').filter((line) => line.trim() !== '' && !EXPECTED.test(line)).map((line) => `server: ${line}`)); });
		for (let i = 0; !(await fetch(`${this.base}/favicon.svg`).then((r) => r.ok, () => false)); i++) {
			if (i > 80 || this.server.exitCode !== null) throw new Error(`the site didn't start:\n${this.log}`);
			await new Promise((r) => setTimeout(r, 100));
		}
		this.browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? CHROMES.find(existsSync), args: ['--no-sandbox'] });
	}

	/** A visitor with a browser of their own. */
	async visitor(options: BrowserContextOptions = {}): Promise<Page> {
		const context = await this.browser!.newContext({ locale: 'en-GB', viewport: { width: 1360, height: 900 }, ...options });
		context.setDefaultTimeout(10_000);
		const page = await context.newPage();
		page.on('pageerror', (e) => this.problems.push(String(e)));
		page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) this.problems.push(m.text()); });
		return page;
	}

	/** Stops everything; false when the server had to be killed. */
	async stop(): Promise<boolean> {
		await this.browser?.close();
		const server = this.server;
		if (server === null || server.exitCode !== null) return true;
		return new Promise((done) => {
			const late = setTimeout(() => { server.kill('SIGKILL'); done(false); }, 5_000);
			server.once('exit', () => { clearTimeout(late); done(true); });
			server.kill();
		});
	}
}

export async function shot(page: Page, name: string): Promise<void> {
	const folder = process.env.SHOTS;
	if (!folder) return;
	mkdirSync(folder, { recursive: true });
	await page.screenshot({ path: join(folder, `${name}.png`), fullPage: true });
}

/** Texts below 4.5:1, things wider than the window: what nobody should have to find by eye. */
export async function lookOver(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const found: string[] = [];
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 1;
		const pen = canvas.getContext('2d', { willReadFrequently: true })!;
		const pixel = (colour: string): number[] => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); return [...pen.getImageData(0, 0, 1, 1).data]; };
		const light = ([r, g, b]: number[]) => { const l = [r, g, b].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) {
			const element = walker.currentNode.parentElement!;
			const text = walker.currentNode.textContent!.trim();
			if (text === '' || !element.checkVisibility() || element.closest('.visually-hidden, .skip, script, style, option, :disabled, [aria-disabled]')) continue;
			let ground = [255, 255, 255, 255];
			for (let e: Element | null = element; e !== null; e = e.parentElement) { const p = pixel(getComputedStyle(e).backgroundColor); if (p[3] === 255) { ground = p; break; } }
			const [a, b] = [light(pixel(getComputedStyle(element).color)), light(ground)].sort((x, y) => y - x);
			const ratio = (a + 0.05) / (b + 0.05);
			if (ratio < 4.5) found.push(`${ratio.toFixed(2)}:1 "${text.slice(0, 40)}"`);
		}
		if (document.documentElement.scrollWidth > innerWidth) found.push(`page is ${document.documentElement.scrollWidth}px wide in a window of ${innerWidth}px`);
		for (const e of document.querySelectorAll('.btn, .bar a, .bar summary, .input, h1, h2, h3')) {
			const box = e.getBoundingClientRect();
			if (e.checkVisibility() && !e.closest('.visually-hidden, .tabs, .table-wrap') && (box.right > innerWidth + 1 || box.left < -1)) found.push(`cut off: ${e.tagName} "${e.textContent!.trim().slice(0, 40)}"`);
		}
		return found;
	});
}
