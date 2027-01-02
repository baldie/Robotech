// `npm run a11y` (#1435): axe-core on the built game's title screen, its
// pause menu (the settings dialog) and a HUD frame in flight. Fails on serious
// or critical violations only (judge.ts); lesser ones are printed. Contrast is
// not checked (#1494); Tab reach is. Then the phone's buttons (#4311,
// visual/touchTargets.ts): each 48 px, 6 px apart, on screen, in a narrow font too.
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
import { answerRelay } from '../release/relay.ts';
import { DESKTOP } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
import { UNLOCK_DEVICE } from '../visual/capture.ts';
import {
	formatViolations,
	CONTRAST_RULES,
	fatalCount,
	RAID_HIDDEN,
	RAID_SHOWN,
	raidFailures,
	type AxeViolation
} from './judge.ts';
import { titleFaults } from './titleFit.ts';
import { noCard } from '../visual/noCard.ts';
import { SCREENS as TOUCH_SCREENS, touchTargetFaults } from '../visual/touchTargets.ts';

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/** WCAG 2.1 A and AA: what a menu and a HUD can be held to. */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];

/** Contrast is not checked (#1494). */
const RULES_OFF = Object.fromEntries(CONTRAST_RULES.map((id) => [id, { enabled: false }]));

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
	{
		name: 'title',
		about: "The title screen a friend's link opens on",
		query: '',
		// The servers answered for (answerRelay): Start a new server can be pressed.
		reach: async (page) => {
			await page.waitForSelector('#mp-new:not([disabled])', { timeout: 90_000 });
		},
		tabRoot: '#intro'
	},
	{
		name: 'top scores',
		about: 'The title with Top scores open on the right (#4496)',
		query: '',
		reach: async (page) => {
			await page.waitForSelector('#mp-new:not([disabled])', { timeout: 90_000 });
			await page.locator('#title-scores-btn').click();
			await page.waitForSelector('#title-scores:not([hidden]) .title-scores-list li', {
				timeout: 10_000
			});
		},
		tabRoot: '#intro'
	},
	{
		name: 'new server',
		about: 'City or Earth for a new multiplayer server (#4495)',
		query: '',
		reach: async (page) => {
			await page.locator('#mp-new:not([disabled])').press('Enter', { timeout: 90_000 });
			await page.waitForSelector('#mp-choose[open]', { timeout: 10_000 });
		},
		tabRoot: '#mp-choose'
	},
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
	{ name: 'hud', about: 'Free flight with the HUD', query: 'intro=0', tabRoot: 'body', raid: true },
	{
		// The scripted seats' lines (`?mpchatdemo=open`, debug): the real panel, no server.
		name: 'chat',
		about: 'Multiplayer chat (#2239): the log and the open chat field',
		query: 'intro=0&mpghosts=2&mpchatdemo=open',
		tabRoot: '.mp-chat'
	},
	{
		// Scripted players (`?mplobbydemo=three`, debug): the real page, no server.
		name: 'lobby',
		about: 'The multiplayer lobby (#4494): players, your name and colour, chat and Start',
		query: 'intro=0&mplobbydemo=three',
		reach: async (page) => {
			await page.waitForSelector('.mp-lobby[open]', { timeout: 10_000 });
		},
		tabRoot: '.mp-lobby'
	},
	{
		// The demo's roster (`?mpchatdemo=1`, debug): the real Players section, no server.
		name: 'roster',
		about: 'The pause menu in a multiplayer world (#2241): Players, and Mute on each other one',
		query: 'intro=0&mpghosts=2&mpchatdemo=1',
		reach: async (page) => {
			await page.locator('#scene').focus();
			await page.keyboard.press('Escape');
			await page.waitForSelector('#settings[open] #mp-roster:not([hidden]) button', {
				timeout: 10_000
			});
		},
		tabRoot: '#mp-roster'
	}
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

async function check(browser: Browser, base: string, screen: Screen): Promise<Found> {
	const context = await browser.newContext({ ...DESKTOP, viewport: { width: 1280, height: 720 } });
	try {
		const page = await context.newPage();
		// David's unlocked device (#1597): the Experimental section and Restart pass stay in the check.
		await page.addInitScript(UNLOCK_DEVICE);
		await answerRelay(page);
		// The screens, not the biome card's black over them (#2021).
		await page.goto(`${base}?${noCard(screen.query ?? '')}`, { waitUntil: 'load' });
		await waitForFrames(page, 10);
		await screen.reach?.(page);
		await page.addScriptTag({ path: AXE });
		const result = (await page.evaluate(
			`axe.run(document, { runOnly: { type: 'tag', values: ${JSON.stringify(TAGS)} }, rules: ${JSON.stringify(RULES_OFF)} }).then((r) => ({ violations: r.violations, incomplete: r.incomplete.map((i) => i.id + ' x' + i.nodes.length) }))`
		)) as { violations: AxeViolation[]; incomplete: string[] };
		const tab = screen.tabRoot ? await tabReach(page, screen.tabRoot) : null;
		if (tab) console.log(`${screen.name} Tab order: ${tab.order.join(' → ') || '(none)'}`);
		const raid = screen.raid
			? raidFailures((await page.evaluate(RAID_VISIBILITY)) as Record<string, string>)
			: [];
		return {
			violations: result.violations,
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
			fatal += fatalCount(violations, unreached, raid);
			console.log(`${screen.name} (${screen.about}): ${lines.length ? '' : 'clean'}`);
			for (const line of lines) console.log(line);
			if (unsure.length) console.log(`  undecided by axe: ${unsure.join(', ')}`);
		}
		const covered = await titleFaults(browser, served.url);
		console.log(`title on short and narrow screens: ${covered.length ? '' : 'clean'}`);
		for (const fault of covered) console.log(`FAIL ${fault}`);
		fatal += covered.length;
		// Tap targets (#4311): every phone button 48 px, 6 px apart, on screen, everywhere.
		const faults = await touchTargetFaults(browser);
		console.log(
			`touch targets (phone buttons in every place, on ${TOUCH_SCREENS.length} screens, turned, in two fonts): ${faults.length ? '' : 'clean'}`
		);
		for (const fault of faults) console.log(`FAIL touch targets: ${fault}`);
		fatal += faults.length;
	} finally {
		await browser.close();
		await served.close();
	}
	console.log(
		fatal
			? `a11y: ${fatal} serious or critical violation(s) or touch target fault(s)`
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
