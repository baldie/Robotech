// `npm run a11y` (#1435): axe-core on the built game's title screen, its
// pause menu (the settings dialog) and a HUD frame in flight. Fails on serious
// or critical violations only (judge.ts); lesser ones are printed.
//
//   npm run build && npm run a11y
//
// Serves `dist/` on a port the OS picks, as the visual check does, and runs on
// the real clock: axe schedules its own work on timers, which a fake clock
// would hold. Exits 1 on a fatal violation, 2 when it could not check.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { Browser, Page } from 'playwright';
import { launchChromium } from '../release/chromium.ts';
import { DESKTOP } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
import { UNLOCK_DEVICE } from '../visual/capture.ts';
import {
	formatViolations,
	isFatal,
	panelContrast,
	RAID_HIDDEN,
	RAID_SHOWN,
	raidFailures,
	ratioOf,
	type AxeViolation,
	type PanelText
} from './judge.ts';

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/** WCAG 2.1 A and AA: what a menu and a HUD can be held to. */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];

interface Screen {
	name: string;
	about: string;
	query: string;
	/** Run in the page once it draws, to reach the screen. */
	reach?: (page: Page) => Promise<void>;
	/** Every visible control inside this must take focus from the Tab key. */
	tabRoot?: string;
	/** Also play a raid cutscene's frame (#834) and check what it hides. */
	raid?: boolean;
}

const SCREENS: Screen[] = [
	{ name: 'title', about: "The title screen a friend's link opens on", query: '' },
	{
		name: 'menu',
		about: 'The pause menu over flight: settings, experiments, controls, credits',
		query: 'intro=0',
		reach: async (page) => {
			await page.locator('#scene').focus();
			await page.keyboard.press('Escape');
			await page.waitForSelector('#settings[open]', { timeout: 10_000 });
		},
		tabRoot: '#settings'
	},
	{ name: 'hud', about: 'Free flight with the HUD', query: 'intro=0', tabRoot: 'body', raid: true }
];

async function waitForFrames(page: Page, n: number): Promise<void> {
	await page.waitForFunction(`(globalThis.__robotechFrames ?? 0) >= ${n}`, undefined, {
		timeout: 120_000,
		polling: 250
	});
}

/** What a check found on one screen. */
interface Found {
	violations: AxeViolation[];
	/** Rules axe could not decide, with how many elements: text over the 3D canvas, mostly. */
	unsure: string[];
	/** Visible controls the Tab key never reached. */
	unreached: string[];
	/** What a raid cutscene hid that it must show, or showed that it must hide. */
	raid: string[];
}

/**
 * Each raid id's computed visibility with the body marked as letterbox.ts
 * marks it, read in the real page's cascade, then the mark goes again.
 */
const RAID_VISIBILITY = `(() => {
	document.body.dataset.scene = 'raid';
	const out = {};
	for (const id of ${JSON.stringify([...RAID_SHOWN, ...RAID_HIDDEN])}) {
		const e = document.querySelector(id);
		if (e) out[id] = getComputedStyle(e).visibility;
	}
	delete document.body.dataset.scene;
	return out;
})()`;

/** A selector-ish name for the focused element, the same for every visit. */
const FOCUSED = `(() => {
	const e = document.activeElement;
	if (!e || e === document.body) return '';
	return e.id ? '#' + e.id : e.tagName.toLowerCase() + ':' + (e.textContent || '').trim().slice(0, 24);
})()`;

/**
 * Presses Tab through the page and names each visible, enabled control under
 * `root` that never took focus: keyboard reachability and, by the order they
 * come, a sane focus order (the order is printed).
 */
async function tabReach(
	page: Page,
	root: string
): Promise<{ order: string[]; unreached: string[] }> {
	const controls = (await page.evaluate(`(() => {
		const root = document.querySelector(${JSON.stringify(root)});
		if (!root) return [];
		const all = root.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
		return [...all]
			.filter((e) => !e.disabled && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert]'))
			.map((e) => e.id ? '#' + e.id : e.tagName.toLowerCase() + ':' + (e.textContent || '').trim().slice(0, 24));
	})()`)) as string[];
	const order: string[] = [];
	for (let i = 0; i < controls.length + 4; i++) {
		await page.keyboard.press('Tab');
		const at = (await page.evaluate(FOCUSED)) as string;
		if (at && !order.includes(at)) order.push(at);
	}
	return { order, unreached: controls.filter((c) => !order.includes(c)) };
}

/**
 * The panels (src/ui/theme.css) draw their opaque fill on `::before`, which
 * axe cannot read, so it leaves every word on a panel undecided. For the
 * check only, the same fill is put on the panel itself, which is what the eye
 * sees behind the words, and the `::before` goes; the frame line round it is
 * two pixels outside them. Axe still leaves the words in the top-layer dialog
 * undecided ("overlapped"), so `PANEL_TEXT` measures them itself.
 */
const PANEL_FILL = `(() => {
	const style = document.createElement('style');
	style.id = 'a11y-panel-fill';
	const panels = [
		'nav button', '#settings', '#settings a', '#settings button',
		'#ai-editor', '#ai-editor button', '#instruments', '#fps', '#loading'
	];
	style.textContent =
		panels.join(', ') + ' { background: var(--ui-fill) !important; }' +
		panels.map((p) => p + '::before').join(', ') + ' { content: none !important; }';
	document.head.append(style);
	if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
})()`;

/** Panels whose words `PANEL_TEXT` measures against the fill behind them. */
const PANEL_ROOTS = ['#settings', '#instruments', '#fps', 'nav', '#loading'];

/**
 * Every visible run of text on a panel with its colour and the first opaque
 * background behind it (after `PANEL_FILL`). A disabled control is exempt
 * from contrast in WCAG, so it is left out.
 */
const PANEL_TEXT = `(() => {
	const out = [];
	const name = (e) => e.id ? '#' + e.id : (e.parentElement && e.parentElement.id ? '#' + e.parentElement.id + ' > ' : '') + e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '');
	for (const root of document.querySelectorAll(${JSON.stringify(PANEL_ROOTS.join(', '))})) {
		for (const e of [root, ...root.querySelectorAll('*')]) {
			const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
			if (!text || e.getClientRects().length === 0 || e.closest('button:disabled, [hidden], [aria-hidden="true"]')) continue;
			const cs = getComputedStyle(e);
			if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
			let bg = 'rgba(0, 0, 0, 0)';
			for (let a = e; a; a = a.parentElement) {
				const c = getComputedStyle(a).backgroundColor;
				const clear = c === 'transparent' || (c.startsWith('rgba(') && c.endsWith(', 0)'));
				if (!clear) { bg = c; break; }
			}
			out.push({ target: name(e), color: cs.color, background: bg, fontPx: parseFloat(cs.fontSize), weight: +cs.fontWeight || 400 });
		}
	}
	return out;
})()`;

async function check(browser: Browser, base: string, screen: Screen): Promise<Found> {
	const context = await browser.newContext({ ...DESKTOP, viewport: { width: 1280, height: 720 } });
	try {
		const page = await context.newPage();
		// David's unlocked device (#1597): the Experimental section and Restart pass stay in the check.
		await page.addInitScript(UNLOCK_DEVICE);
		await page.goto(base + (screen.query ? `?${screen.query}` : ''), { waitUntil: 'load' });
		await waitForFrames(page, 10);
		await screen.reach?.(page);
		await page.evaluate(PANEL_FILL);
		await page.addScriptTag({ path: AXE });
		const result = (await page.evaluate(
			`axe.run(document, { runOnly: { type: 'tag', values: ${JSON.stringify(TAGS)} } }).then((r) => ({ violations: r.violations, incomplete: r.incomplete.map((i) => i.id + ' x' + i.nodes.length) }))`
		)) as { violations: AxeViolation[]; incomplete: string[] };
		const texts = (await page.evaluate(PANEL_TEXT)) as PanelText[];
		const panels = panelContrast(texts);
		const lowest = Math.min(...texts.map(ratioOf));
		console.log(
			`${screen.name}: ${texts.length} runs of panel text measured` +
				(texts.length ? `, lowest ${lowest.toFixed(1)}:1` : '')
		);
		const tab = screen.tabRoot ? await tabReach(page, screen.tabRoot) : null;
		if (tab) console.log(`${screen.name} Tab order: ${tab.order.join(' → ') || '(none)'}`);
		const raid = screen.raid
			? raidFailures((await page.evaluate(RAID_VISIBILITY)) as Record<string, string>)
			: [];
		return {
			violations: [...result.violations, ...panels],
			unsure: result.incomplete,
			unreached: tab?.unreached ?? [],
			raid
		};
	} finally {
		await context.close();
	}
}

async function main(): Promise<number> {
	const served = await serveDir(resolve(import.meta.dirname, '../../dist'));
	const browser = await launchChromium();
	let fatal = 0;
	try {
		for (const screen of SCREENS) {
			const { violations, unsure, unreached, raid } = await check(browser, served.url, screen);
			const lines = formatViolations(screen.name, violations);
			for (const control of unreached)
				lines.push(`FAIL ${screen.name}: keyboard (serious) Tab never reaches ${control}`);
			for (const failure of raid) lines.push(`FAIL ${screen.name}: ${failure}`);
			fatal += violations.filter(isFatal).length + unreached.length + raid.length;
			console.log(`${screen.name} (${screen.about}): ${lines.length ? '' : 'clean'}`);
			for (const line of lines) console.log(line);
			if (unsure.length) console.log(`  undecided by axe: ${unsure.join(', ')}`);
		}
	} finally {
		await browser.close();
		await served.close();
	}
	console.log(
		fatal
			? `a11y: ${fatal} serious or critical violation(s)`
			: 'a11y: no serious or critical violations'
	);
	return fatal ? 1 : 0;
}

main().then(
	(code) => process.exit(code),
	(err: unknown) => {
		console.error(err);
		process.exit(2);
	}
);
