// The phone's buttons measured in every state and on every screen (#4311):
// the real index.html and style sheets in Chromium as a touch phone, with the
// controls each moment shows un-hidden, at small and large screens in both
// holds and after turning from one to the other. No game boots (no build, no
// GPU): the layout is CSS alone, so this takes seconds.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import type { Browser } from 'playwright';
import { devices } from 'playwright';
import { readTouchControls, touchLayoutProblems, touchTargetProblems } from './touchLayout.ts';

const ROOT = resolve(import.meta.dirname, '../..');

/** The screens: small and large phones, upright then on their side (CSS px). */
export const SCREENS: readonly { name: string; width: number; height: number }[] = [
	{ name: 'small upright', width: 320, height: 568 },
	{ name: 'common upright', width: 360, height: 640 },
	{ name: 'Pixel 7 upright', width: 412, height: 839 },
	{ name: 'small sideways', width: 568, height: 320 },
	{ name: 'common sideways', width: 640, height: 360 },
	{ name: 'Pixel 7 sideways', width: 863, height: 360 },
	{ name: 'tall sideways', width: 844, height: 390 }
];

export interface Moment {
	name: string;
	/** Button ids shown. */
	shown: readonly string[];
	/** body[data-foot]: 'in' is Battloid, as the game sets it. */
	foot?: string;
	/** Slots the game sets on buttons by script (ui/hud/exitButton.ts). */
	slots?: Record<string, number>;
	/** A world's chat button shown (#3364). */
	chat?: boolean;
	/** The Use prompt in the centre shown. */
	use?: boolean;
}

/** What the HUD shows in each place a friend stands (index.html, ui/hud/*Button.ts). */
export const MOMENTS: readonly Moment[] = [
	{ name: 'fighter', shown: ['reset', 'menu', 'transform', 'fire', 'missile'] },
	{
		name: 'guardian',
		shown: ['reset', 'menu', 'transform', 'battloid', 'fire'],
		chat: true
	},
	{
		name: 'Battloid',
		shown: ['reset', 'menu', 'transform', 'battloid', 'fire', 'hop', 'crouch', 'exit'],
		foot: 'in',
		slots: { exit: 5 },
		chat: true
	},
	{
		name: 'on foot',
		shown: ['reset', 'menu', 'hop', 'crouch', 'drop', 'drive', 'fire'],
		use: true
	},
	{ name: 'in a car', shown: ['reset', 'menu', 'drive', 'gas'] },
	{
		name: 'on the Cyclone',
		shown: ['reset', 'menu', 'transform', 'fire', 'gas', 'drive'],
		chat: true
	},
	{
		name: 'in the Cyclone armour',
		shown: ['reset', 'menu', 'transform', 'fire', 'missile', 'hop'],
		chat: true
	}
];

/** index.html with the game's scripts cut out: the markup and the style sheet, nothing that runs. */
export function hudPage(moment: Moment): string {
	let html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
	html = html.replace(/<script[\s\S]*?<\/script>/g, '');
	html = html.replace('<head>', '<head><base href="/">');
	const slots = Object.entries(moment.slots ?? {})
		.map(([id, n]) => `document.querySelector('#${id}').style.setProperty('--thumb-slot', '${n}');`)
		.join('');
	const show = moment.shown.map((id) => `#${id}`).join(',');
	const set = `
		document.body.dataset.intro = 'flight';
		delete document.body.dataset.covered;
		document.body.dataset.prompts = 'plate';
		document.body.dataset.usekey = 'new';
		${slots}
		${moment.foot ? `document.body.dataset.foot = ${JSON.stringify(moment.foot)};` : ''}
		for (const el of document.querySelectorAll(${JSON.stringify(show)})) el.hidden = false;
		const radar = document.querySelector('#radar'); if (radar) radar.hidden = false;
		${
			moment.use
				? `const use = document.querySelector('#repair-radial'); if (use) use.hidden = false;`
				: ''
		}
		${
			moment.chat
				? `const chat = document.createElement('button'); chat.className = 'mp-chat-open'; chat.textContent = 'Chat'; document.querySelector('nav').append(chat);`
				: ''
		}`;
	return html.replace('</body>', `<script>${set}</script></body>`);
}

/** The page's html at `/`, the repo's own files (the style sheets) for the rest, on a port the OS picks. */
export async function serveHud(html: string): Promise<{ url: string; close(): Promise<void> }> {
	const server = createServer((req, res) => {
		const path = (req.url ?? '/').split('?')[0]!;
		if (path === '/') {
			res.setHeader('content-type', 'text/html; charset=utf-8');
			res.end(html);
			return;
		}
		const file = join(ROOT, normalize(path));
		if (!file.startsWith(ROOT) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
			res.statusCode = 404;
			res.end();
			return;
		}
		res.setHeader(
			'content-type',
			extname(file) === '.css' ? 'text/css' : 'application/octet-stream'
		);
		createReadStream(file).pipe(res);
	});
	await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
	const { port } = server.address() as { port: number };
	return {
		url: `http://127.0.0.1:${port}/`,
		close: () => new Promise<void>((ok) => server.close(() => ok()))
	};
}

/**
 * Every fault of every moment on every screen, as "moment, screen: fault". Each
 * moment is also turned: upright to sideways and back on the one page, the
 * rotation a player does.
 */
export async function touchTargetFaults(
	browser: Browser,
	moments: readonly Moment[] = MOMENTS,
	screens: typeof SCREENS = SCREENS
): Promise<string[]> {
	const faults: string[] = [];
	for (const moment of moments) {
		const served = await serveHud(hudPage(moment));
		const context = await browser.newContext({
			...devices['Pixel 7']!,
			viewport: { width: 360, height: 640 },
			reducedMotion: 'reduce'
		});
		try {
			const page = await context.newPage();
			await page.goto(served.url, { waitUntil: 'load' });
			const look = async (label: string) => {
				const layout = await readTouchControls(page);
				for (const p of [...touchLayoutProblems(layout), ...touchTargetProblems(layout)])
					faults.push(`${moment.name}, ${label}: ${p}`);
			};
			for (const s of screens) {
				await page.setViewportSize({ width: s.width, height: s.height });
				await look(`${s.name} ${s.width}×${s.height}`);
			}
			// Turned: sideways, upright, sideways again, ending where it started.
			for (const [w, h] of [
				[640, 360],
				[360, 640],
				[568, 320],
				[320, 568]
			] as const) {
				await page.setViewportSize({ width: w, height: h });
				await look(`turned to ${w}×${h}`);
			}
		} finally {
			await context.close();
			await served.close();
		}
	}
	return faults;
}
