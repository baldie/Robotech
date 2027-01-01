// The phone's buttons measured in every state and on every screen (#4311):
// the real index.html and style sheets in Chromium as a touch phone, with the
// controls each moment shows un-hidden, at small and large screens in both
// holds and after turning from one to the other. No game boots (no GPU): the
// layout is CSS alone, so this takes seconds. Every control found on the page is
// measured, not a list of them, and all of it twice: in the font this machine falls
// back to and in one as narrow as the condensed faces phones and Windows have.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import type { Browser, Page } from 'playwright';
import { devices } from 'playwright';
import { build } from 'vite';
import { STORE_ITEMS, TRUCK_ITEMS } from '../../src/core/economy/economy.ts';
import { HOW, LINES } from '../../src/core/nudge/lines.ts';
import {
	TOUCH_CONTROLS,
	touchLayoutProblems,
	touchTargetProblems,
	type Box,
	type TouchLayout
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
		chat: true,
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
 * longest (ui/hud: waveHud, missionLine, tankWords, barrageAlert).
 */
export const TOP_TEXT = {
	counter: ['waves', '<span class="counter">Wave 12</span>'],
	pips: ['waves', '<span class="pip"></span>'.repeat(4) + '<span class="pip boss"></span>'],
	mission: ['mission-line', `<strong>${LINES.refuel}</strong><span>${HOW.refuel!(null)}</span>`],
	breach: ['mission-line', `<strong>${LINES.breach}</strong>`],
	tank: ['tank-words', 'Protoculture fuel empty'],
	barrage: [
		'barrage-alert',
		'<strong>Destroid barrage landing</strong><span class="arrow">↑</span>'
	]
} as const satisfies Record<string, readonly [id: string, inner: string]>;
type TopText = keyof typeof TOP_TEXT;

/** A depot's chips with every level, note and price on them, as `storeChips` takes them. */
const WALLET = {
	dolls: 99,
	levels: { rate: 1, capacity: 1, damage: 1, armour: 1 },
	beacon: 'owed'
};
const TRUCK_LINES = TRUCK_ITEMS.map((item) => ({ item, level: { now: 1, of: 3 }, price: 99 }));

/**
 * What the economy's HUD shows, as the script's text that makes each view (StoreHudView).
 * The real ui/hud/storeHud.ts draws it, so its buttons here are the game's own.
 */
export const ECONOMY_VIEWS = {
	countdown: `{ dolls: 99, left: 45, readyKey: StoreHud.readyKey('touch'), store: null }`,
	shut: `{ dolls: null, scrap: 99, left: null, readyKey: null, store: null, shut: true }`,
	depot: `{ dolls: 99, left: 45, readyKey: StoreHud.readyKey('touch'), store: StoreHud.storeChips(${JSON.stringify(WALLET)}, { kind: 'salvo', level: 4 }, () => null, 'touch') }`,
	truck: `{ dolls: null, scrap: 99, left: 45, readyKey: StoreHud.readyKey('touch'), store: StoreHud.truckChips(${JSON.stringify(TRUCK_LINES)}, () => null, 'touch') }`
} as const;
type EconomyView = keyof typeof ECONOMY_VIEWS;
/** The buttons each of those views must put on the page, or the check measured nothing. */
const ECONOMY_BUTTONS: Record<EconomyView, number> = {
	countdown: 1,
	shut: 0,
	depot: 1 + STORE_ITEMS.length,
	truck: 1 + TRUCK_ITEMS.length
};

/** The words that can be up together; `places`, where a moment's name must hold one of them. */
export const TOGETHER: readonly {
	words: readonly TopText[];
	economy?: EconomyView;
	places?: readonly string[];
}[] = [
	{ words: ['breach'] },
	{ words: ['mission'] },
	{ words: ['mission', 'tank'], places: ['Cyclone'] },
	{ words: ['counter'], economy: 'countdown' },
	{ words: ['pips'], economy: 'countdown' },
	{ words: ['pips', 'tank'], economy: 'countdown', places: ['Cyclone'] },
	{ words: ['counter'], economy: 'shut' },
	{ words: ['pips', 'tank'], economy: 'shut', places: ['Cyclone'] },
	{ words: ['pips', 'barrage'] },
	{ words: ['counter', 'barrage'], economy: 'countdown' },
	{ words: ['counter'], economy: 'depot', places: ['on foot'] },
	{ words: ['pips'], economy: 'truck', places: ['on foot', 'Cyclone'] }
];

/**
 * The fonts every screen is measured in. `--ui-font` names condensed system faces
 * a Linux machine has none of, so a word-wide button passed there and was under size
 * on Windows and phones. The narrow one is Arial (or Liberation Sans, the same
 * widths) drawn 82% wide at full height: Arial Narrow, the narrowest in `--ui-font`.
 */
export const FONTS = ['fallback', 'narrow'] as const;
const NARROW = 'Touch Check Narrow';
const NARROW_CSS = `
	@font-face {
		font-family: '${NARROW}';
		src: local('Arial'), local('Liberation Sans'), local('LiberationSans');
		font-weight: 100 900;
		size-adjust: 82%;
		ascent-override: 110%;
		descent-override: 26%;
	}
	html[data-font='narrow']:root:root { --ui-font: '${NARROW}'; }`;
/** How wide "CHAT" may be in the narrow font, in em: 2.23 is right, Arial is 2.72. */
const NARROW_CHAT = 2.4;

/** Turns the page to `font`; throws when this machine cannot draw the narrow one, never passes over it. */
async function useFont(page: Page, font: (typeof FONTS)[number]): Promise<void> {
	const em = (await page.evaluate(`(async () => {
		document.documentElement.dataset.font = '${font}';
		if ('${font}' !== 'narrow') return 0;
		await document.fonts.load("600 100px '${NARROW}'");
		const el = document.createElement('span');
		el.style.cssText = "position:fixed;white-space:nowrap;letter-spacing:0;font:600 100px '${NARROW}',monospace";
		el.textContent = 'CHAT';
		document.body.append(el);
		const em = el.getBoundingClientRect().width / 100;
		el.remove();
		return em;
	})()`)) as number;
	if (em > NARROW_CHAT)
		throw new Error(
			`touch targets: no narrow font to check with ("CHAT" is ${em.toFixed(2)} em wide); install Arial or Liberation Sans`
		);
}

/** ui/hud/storeHud.ts as one script, its exports on `StoreHud`. */
async function storeHudScript(): Promise<string> {
	const result = await build({
		configFile: false,
		root: ROOT,
		publicDir: false,
		logLevel: 'warn',
		build: {
			write: false,
			lib: { entry: join(ROOT, 'src/ui/hud/storeHud.ts'), formats: ['iife'], name: 'StoreHud' }
		}
	});
	const outputs = (Array.isArray(result) ? result : [result]) as {
		output: { type: string; code?: string }[];
	}[];
	const code = outputs.flatMap((r) => r.output).find((o) => o.type === 'chunk')?.code;
	if (!code) throw new Error('touch targets: storeHud.ts built to nothing');
	return code;
}

/** Puts up these words and this economy view, in place of the last ones. */
async function showWords(
	page: Page,
	words: readonly TopText[],
	economy?: EconomyView
): Promise<void> {
	await page.evaluate(`(() => {
		document.querySelectorAll('.top-text').forEach((el) => el.remove());
		for (const [id, inner] of ${JSON.stringify(words.map((w) => TOP_TEXT[w]))}) {
			const el = document.createElement('div');
			el.id = id;
			el.className = 'top-text';
			el.innerHTML = inner;
			document.body.append(el);
		}
		globalThis.storeHud ??= StoreHud.createStoreHud(document.body, { buy() {}, ready() {} });
		storeHud.update(${economy ? ECONOMY_VIEWS[economy] : 'null'});
	})()`);
}

/** Anything a finger can press, whatever its name: a new button is measured with no list to add it to. */
const PRESSABLE = [
	...TOUCH_CONTROLS,
	'button',
	'a[href]',
	'input',
	'select',
	'textarea',
	'[role="button"]'
].join(',');
const TEXTS = [
	'#waves',
	'#mission-line',
	'#tank-words',
	'#economy .clock',
	'#economy .shut',
	'#economy .title',
	'#barrage-alert'
];

/** Every control and every piece of words drawn now, in CSS px. */
async function readScreen(page: Page): Promise<TouchLayout & { texts: Box[] }> {
	return (await page.evaluate(`(() => {
		const listed = ${JSON.stringify(TOUCH_CONTROLS)};
		const box = (el, id) => {
			const style = getComputedStyle(el);
			const r = el.getBoundingClientRect();
			if (style.visibility !== 'visible' || r.width < 1 || r.height < 1) return [];
			return [{ id, left: r.left, top: r.top, right: r.right, bottom: r.bottom }];
		};
		const controls = [...document.querySelectorAll(${JSON.stringify(PRESSABLE)})].flatMap((el) => {
			const known = listed.find((q) => el.matches(q));
			if (!known && getComputedStyle(el).pointerEvents === 'none') return [];
			return box(el, known ?? (el.id ? '#' + el.id : '"' + el.textContent.trim() + '"'));
		});
		const texts = ${JSON.stringify(['#fps', ...TEXTS])}.flatMap((q) => {
			const el = document.querySelector(q);
			return el ? box(el, q) : [];
		});
		return { viewport: { width: innerWidth, height: innerHeight }, controls, texts };
	})()`)) as TouchLayout & { texts: Box[] };
}

/**
 * Every two things drawn over each other of which one at least is words: each of the words
 * up against the others, the frame rate and every control. On an upright screen only the
 * economy's words are judged: the rest have their old places there, which #4311 left alone.
 */
export function coveredText({
	viewport: { width, height },
	controls,
	texts
}: TouchLayout & { texts: readonly Box[] }): string[] {
	const faults: string[] = [];
	const upright = width < height;
	const words = texts.filter((t) => t.id !== '#fps' && (!upright || t.id.startsWith('#economy')));
	const rest = [...texts.filter((t) => t.id === '#fps'), ...controls];
	words.forEach((b, i) => {
		if (b.left < -0.5 || b.right > width + 0.5) faults.push(`${b.id} runs off the screen`);
		for (const a of [...words.slice(i + 1), ...rest]) {
			// Known (#4311): with the countdown up too, a 320 px tall screen has no room left
			// for the alert over the Use prompt; the alert clips the top of its ring.
			if (height <= 320 && b.id === '#barrage-alert' && a.id === '#repair-radial') continue;
			const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
			const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
			if (w > 0.5 && h > 0.5)
				faults.push(`${a.id} and ${b.id} overlap by ${Math.round(w)}×${Math.round(h)} px`);
		}
	});
	return faults;
}

/** index.html with the game's scripts cut out: the markup and the style sheet, nothing that runs. */
export function hudPage(moment: Moment): string {
	let html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
	// The title is taken off the page before flight (ui/intro.ts).
	html = html.replace(/<section id="intro"[\s\S]*?<\/section>/, '');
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
		// The game's script makes the radar (ui/hud/radar.ts).
		const radar = document.createElement('canvas'); radar.id = 'radar'; document.body.append(radar);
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
	const storeHud = await storeHudScript();
	// Every moment at once, each on its own page.
	const all = moments.map(async (moment) => {
		const faults: string[] = [];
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
			await page.addScriptTag({ content: storeHud });
			await page.addStyleTag({ content: NARROW_CSS });
			const look = async (label: string) => {
				for (const font of FONTS) {
					await useFont(page, font);
					const where = `${label}, ${font} font`;
					await showWords(page, []);
					const bare = await readScreen(page);
					const buttons = bare.controls.length;
					for (const p of [...touchLayoutProblems(bare), ...touchTargetProblems(bare)])
						faults.push(`${moment.name}, ${where}: ${p}`);
					for (const id of moment.shown)
						if (!bare.controls.some((c) => c.id === `#${id}`))
							faults.push(`${moment.name}, ${where}: #${id} is not drawn, so not measured`);
					for (const { words, economy, places } of TOGETHER) {
						if (places && !places.some((p) => moment.name.includes(p))) continue;
						await showWords(page, words, economy);
						const screen = await readScreen(page);
						const drawn = screen.controls.length;
						// Known: an open store is drawn over the radar where it reaches it. The radar takes
						// no press itself (the scene reads it), so a chip there gets the tap.
						if (economy === 'depot' || economy === 'truck')
							screen.controls = screen.controls.filter((c) => c.id !== '#radar');
						const found = [
							...touchLayoutProblems(screen),
							...touchTargetProblems(screen),
							...coveredText(screen)
						];
						const more = economy ? ECONOMY_BUTTONS[economy] : 0;
						if (drawn !== buttons + more)
							found.push(`${drawn - buttons} more buttons drawn, not ${more}`);
						const up = [...words, ...(economy ? [economy] : [])].join(' + ');
						for (const p of found) faults.push(`${moment.name} with ${up}, ${where}: ${p}`);
					}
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
		return faults;
	});
	return (await Promise.all(all)).flat();
}
