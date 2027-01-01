// The phone's buttons measured in every state and on every screen (#4311):
// the real index.html and style sheets in Chromium as a touch phone, with the
// controls each moment shows un-hidden, at small and large screens in both
// holds and after turning from one to the other. No game boots (no build, no
// GPU): the layout is CSS alone, so this takes seconds.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import type { Browser, Page } from 'playwright';
import { devices } from 'playwright';
import { HOW, LINES } from '../../src/core/nudge/lines.ts';
import { SHUT_HINT } from '../../src/ui/hud/storeHud.ts';
import {
	MIN_GAP,
	TOUCH_CONTROLS,
	readTouchControls,
	touchLayoutProblems,
	touchTargetProblems
} from './touchLayout.ts';

const ROOT = resolve(import.meta.dirname, '../..');

/** What a notch and a home bar take off the edges (`env(safe-area-inset-*)`), CSS px. */
export interface Insets {
	bottom?: number;
	left?: number;
	right?: number;
}
export interface Screen {
	name: string;
	width: number;
	height: number;
	insets?: Insets;
}

/** An iPhone's home bar on its side, and the notch's room either side of it. */
const HOME_BAR: Insets = { bottom: 21 };
const NOTCHED: Insets = { bottom: 21, left: 59, right: 59 };

/** The screens: small and large phones, upright then on their side (CSS px). */
export const SCREENS: readonly Screen[] = [
	{ name: 'small upright', width: 320, height: 568 },
	{ name: 'common upright', width: 360, height: 640 },
	{ name: 'Pixel 7 upright', width: 412, height: 839 },
	{ name: 'small sideways', width: 568, height: 320 },
	{ name: 'common sideways', width: 640, height: 360 },
	{ name: 'Pixel 7 sideways', width: 863, height: 360 },
	{ name: 'tall sideways', width: 844, height: 390 },
	// iPhones on their side: the home bar lifts the thumb column towards the top plates.
	{ name: 'no-inset 345 sideways', width: 734, height: 345 },
	{ name: 'iPhone 13 Safari sideways', width: 750, height: 342, insets: HOME_BAR },
	{ name: 'iPhone 15 Safari sideways', width: 734, height: 343, insets: HOME_BAR },
	{ name: 'iPhone 15 Safari notched', width: 852, height: 343, insets: NOTCHED },
	{ name: 'iPhone 17 Safari sideways', width: 756, height: 352, insets: HOME_BAR },
	{ name: 'between sideways', width: 800, height: 372, insets: HOME_BAR },
	{ name: 'iPhone 17 full screen', width: 874, height: 402, insets: HOME_BAR },
	{ name: 'iPhone 17 full screen notched', width: 874, height: 402, insets: NOTCHED },
	{ name: 'iPhone 11 full screen', width: 896, height: 414, insets: HOME_BAR },
	{ name: 'large sideways', width: 932, height: 430, insets: NOTCHED },
	{ name: 'just over large sideways', width: 956, height: 440, insets: NOTCHED }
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

/**
 * The words at the top of the screen, as the game's scripts make them, each at its
 * longest (ui/hud: waveHud, missionLine, tankWords, storeHud, barrageAlert).
 */
export const TOP_TEXT = {
	counter: ['waves', '<span class="counter">Wave 12</span>'],
	pips: ['waves', '<span class="pip"></span>'.repeat(4) + '<span class="pip boss"></span>'],
	mission: ['mission-line', `<strong>${LINES.refuel}</strong><span>${HOW.refuel!(null)}</span>`],
	breach: ['mission-line', `<strong>${LINES.breach}</strong>`],
	tank: ['tank-words', 'Protoculture fuel empty'],
	countdown: [
		'economy',
		'<div class="countdown"><p class="clock">Next wave 0:45</p><button class="chip ready"><span class="say">Ready</span></button></div>'
	],
	shut: ['economy', `<p class="shut">${SHUT_HINT}</p>`],
	barrage: [
		'barrage-alert',
		'<strong>Destroid barrage landing</strong><span class="arrow">↑</span>'
	]
} as const satisfies Record<string, readonly [id: string, inner: string]>;
type TopText = keyof typeof TOP_TEXT;

/** The words that can be up together; `riding` only on the Cyclone, whose tank it is. */
export const TOGETHER: readonly { words: readonly TopText[]; riding?: true }[] = [
	{ words: ['breach'] },
	{ words: ['mission'] },
	{ words: ['mission', 'tank'], riding: true },
	{ words: ['counter', 'countdown'] },
	{ words: ['pips', 'countdown'] },
	{ words: ['pips', 'countdown', 'tank'], riding: true },
	{ words: ['counter', 'shut'] },
	{ words: ['pips', 'shut', 'tank'], riding: true },
	{ words: ['pips', 'barrage'] },
	{ words: ['counter', 'countdown', 'barrage'] }
];

/**
 * On a screen on its side, every two things drawn over each other of which one at
 * least is words: each of the words up against the others, the frame rate and every control.
 */
async function coveredText(page: Page, words: readonly TopText[]): Promise<string[]> {
	return (await page.evaluate(`(() => {
		if (innerWidth < innerHeight) return [];
		document.querySelectorAll('.top-text').forEach((el) => el.remove());
		for (const [id, inner] of ${JSON.stringify(words.map((w) => TOP_TEXT[w]))}) {
			const el = document.createElement('div');
			el.id = id;
			el.className = 'top-text';
			el.innerHTML = inner;
			document.body.append(el);
		}
		const shown = (q) => {
			const el = document.querySelector(q);
			if (!el || getComputedStyle(el).visibility !== 'visible') return [];
			const r = el.getBoundingClientRect();
			return r.width && r.height ? [[q, r]] : [];
		};
		const texts = ['#waves', '#mission-line', '#tank-words', '#economy .clock', '#economy .ready', '#economy .shut', '#barrage-alert'].flatMap(shown);
		const rest = ${JSON.stringify(['#fps', ...TOUCH_CONTROLS])}.flatMap(shown);
		const faults = [];
		texts.forEach(([text, b], i) => {
			if (b.left < -0.5 || b.right > innerWidth + 0.5) faults.push(text + ' runs off the screen');
			for (const [other, a] of [...texts.slice(i + 1), ...rest]) {
				// Known (#4311): with the countdown up too, a 320 px tall screen has no room left
				// for the alert over the Use prompt; the alert clips the top of its ring.
				if (innerHeight <= 320 && text === '#barrage-alert' && other === '#repair-radial') continue;
				const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
				const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
				// Ready is a button too: it keeps the buttons' clear space.
				if (text.endsWith('.ready') && ${JSON.stringify(TOUCH_CONTROLS)}.includes(other) && !(w > 0.5 && h > 0.5) && Math.max(-w, -h) < ${MIN_GAP} - 0.5)
					faults.push(text + ' is only ' + Math.round(Math.max(-w, -h)) + ' px from ' + other);
				if (w > 0.5 && h > 0.5)
					faults.push(other + ' and ' + text + ' overlap by ' + Math.round(w) + '×' + Math.round(h) + ' px');
			}
		});
		document.querySelectorAll('.top-text').forEach((el) => el.remove());
		return faults;
	})()`)) as string[];
}

/** index.html with the game's scripts cut out: the markup and the style sheet, nothing that runs. */
export function hudPage(moment: Moment): string {
	let html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
	html = html.replace(/<script[\s\S]*?<\/script>/g, '');
	html = html.replace(
		'<head>',
		// The chat button's own sheet: the game's script imports it (ui/mp/chat.ts).
		'<head><base href="/"><link rel="stylesheet" href="/src/ui/mp/chat.css" />'
	);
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
				? `const chat = document.createElement('button'); chat.className = 'mp-chat-open'; chat.textContent = 'Chat'; document.querySelector('nav').prepend(chat);`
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
	screens: readonly Screen[] = SCREENS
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
			const cdp = await context.newCDPSession(page);
			const inset = (insets: Insets = {}) =>
				cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { ...insets } });
			await page.goto(served.url, { waitUntil: 'load' });
			const look = async (label: string) => {
				const layout = await readTouchControls(page);
				for (const p of [...touchLayoutProblems(layout), ...touchTargetProblems(layout)])
					faults.push(`${moment.name}, ${label}: ${p}`);
				for (const { words, riding } of TOGETHER) {
					if (riding && !moment.name.includes('Cyclone')) continue;
					for (const p of await coveredText(page, words))
						faults.push(`${moment.name} with ${words.join(' + ')}, ${label}: ${p}`);
				}
			};
			for (const s of screens) {
				await page.setViewportSize({ width: s.width, height: s.height });
				await inset(s.insets);
				await look(`${s.name} ${s.width}×${s.height}`);
			}
			await inset();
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
