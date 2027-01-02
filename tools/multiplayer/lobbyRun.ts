// The lobby played for real (#4494): `npx tsx tools/multiplayer/lobbyRun.ts [keyboard|gamepad|touch|again]`
// after `npm run build`. Two browsers on the built game and the real server (src/server):
// the first has one way in alone, from the title to the game; the second is its friend,
// and types. It fails if either is not in the same world at wave 1, and says how long
// Start took once both had the level loaded. `again` loses the first game at once and sees
// the two back in the lobby with its score, and started again. Pictures go to test-results/lobby/.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import type { Page } from 'playwright';
import { WAVES_START } from '../../src/core/net/mp/hostedWorld.ts';
import { startRun } from '../../src/core/net/start.ts';
import type { Run, RunRules } from '../../src/core/run.ts';
import { startMpServer } from '../../src/server/host.ts';
import { launchChromium } from '../release/chromium.ts';
import { serveDir } from '../visual/serve.ts';

type Way = 'keyboard' | 'gamepad' | 'touch' | 'again';
const way = (process.argv[2] ?? 'keyboard') as Way;
const OUT = resolve(import.meta.dirname, '../../test-results/lobby');
const LOAD_MS = 400_000;

/** A pad the page finds, its buttons held by `__pad`. */
const PAD = `(() => {
	const held = new Set();
	globalThis.__pad = held;
	navigator.getGamepads = () => [{ id: 'Standard', index: 0, connected: true, mapping: 'standard', timestamp: performance.now(), axes: [0, 0, 0, 0],
		buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: held.has(i), touched: held.has(i), value: held.has(i) ? 1 : 0 })) }];
})()`;
const BUTTON = { A: 0, B: 1, up: 12, down: 13, left: 14, right: 15 } as const;

async function press(page: Page, button: keyof typeof BUTTON) {
	// Held for a frame of the lobby's own loop, however slow this machine draws.
	for (const act of ['add', 'delete'])
		await page.evaluate(
			`new Promise((done) => { __pad.${act}(${BUTTON[button]}); requestAnimationFrame(() => requestAnimationFrame(() => done(0))); })`
		);
}
const focusedText = (page: Page) =>
	page.evaluate(
		'document.activeElement?.matches("button") ? document.activeElement.textContent : ""'
	) as Promise<string>;
/** One step of the marker at a time until it is on what says `text`. */
async function until(page: Page, step: () => Promise<void>, text: string) {
	for (let i = 0; i < 14; i++) {
		if ((await focusedText(page)).includes(text)) return;
		await step();
	}
	throw new Error(`the marker never reached "${text}"`);
}
const focusName = async (page: Page, step: () => Promise<void>) => {
	for (let i = 0; i < 8; i++) {
		if ((await page.evaluate('document.activeElement?.id')) === 'mp-lobby-name') return;
		await step();
	}
	throw new Error('the marker never reached the name');
};

const site = await serveDir(
	resolve(import.meta.dirname, process.env['LOBBY_DIST'] ?? '../../dist')
);
const origin = new URL(site.url).origin;
let flown = 0;
/** For `again`, whoever comes in first is missing in action from their first step. */
const start = (rules: RunRules): Run => {
	const run = startRun(rules, WAVES_START);
	if (way !== 'again' || flown++) return run;
	const mia = { atMs: run.clock, afoot: false, at: run.craft.position, from: null, wave: 0 };
	return { ...run, death: { ...run.death, mia } };
};
// A minute to read the end by, for a machine that takes a quarter of one to go in.
const server = await startMpServer({ port: 0, origins: [origin], start, lostMs: 60_000 });
const browser = await launchChromium();
mkdirSync(OUT, { recursive: true });
const url = `${origin}/?mpserver=ws://localhost:${server.port}&intro=1`;
const worlds = async () =>
	(await (
		await fetch(`http://localhost:${server.port}/worlds?shared=1&waves=1&lobby=1`, {
			headers: { origin }
		})
	).json()) as { worlds: { id: string; lobby?: boolean; wave: number; playing: number }[] };

async function open(touch: boolean, pad: boolean, link = url) {
	const context = await browser.newContext(
		touch
			? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
			: { viewport: link === url ? { width: 960, height: 540 } : { width: 400, height: 300 } }
	);
	context.setDefaultTimeout(LOAD_MS);
	const page = await context.newPage();
	page.on('pageerror', (e) => console.log('page error:', e.message));
	if (pad) await page.addInitScript(PAD);
	await page.goto(link);
	return page;
}

let code = 0;
try {
	const host = await open(way === 'touch', way === 'gamepad');
	// From the title by the same way in (#4495): Start a new server, then the city.
	await host.locator('#mp-new:not([disabled])').waitFor({ timeout: LOAD_MS });
	if (way === 'touch') {
		await host.locator('#mp-new').tap();
		await host.locator('#mp-choose button', { hasText: 'City' }).tap();
	} else {
		const step = (b: 'down' | 'A') => () =>
			way === 'gamepad'
				? press(host, b)
				: host.keyboard.press(b === 'down' ? 'ArrowDown' : 'Enter');
		await until(host, step('down'), 'Start a new server');
		await step('A')();
		await until(host, step('down'), 'City');
		await step('A')();
	}
	const lobby = host.locator('.mp-lobby[open]');
	await lobby.waitFor({ timeout: LOAD_MS });
	console.log('host in the lobby');
	const [world] = (await worlds()).worlds;
	const friend = await open(false, false, `${url}&world=${world!.id}`);
	await friend.locator('.mp-lobby[open]').waitFor({ timeout: LOAD_MS });
	console.log('friend in by the link');
	await friend.locator('#mp-lobby-name').fill('Lisa');
	await host.locator('.mp-lobby-player', { hasText: 'Lisa' }).waitFor({ timeout: LOAD_MS });

	if (way === 'keyboard' || way === 'again') {
		const key = (name: string) => () => host.keyboard.press(name);
		await focusName(host, key('ArrowUp'));
		await host.keyboard.type('Rick');
		await host.keyboard.press('ArrowDown');
		await until(host, key('ArrowRight'), 'green');
		await host.keyboard.press('Enter');
		await host.keyboard.press('ArrowDown');
		await until(host, key('ArrowRight'), "I'm ready");
		await host.keyboard.press('Enter');
		await host.keyboard.press('ArrowDown');
		await host.keyboard.type('hello there');
		await host.keyboard.press('Enter');
		await friend.getByText('hello there').waitFor({ timeout: LOAD_MS });
	} else if (way === 'gamepad') {
		const pad = (b: keyof typeof BUTTON) => () => press(host, b);
		await focusName(host, pad('up'));
		for (const b of ['A', 'up', 'right', 'up', 'up', 'A', 'down'] as const) await press(host, b);
		await until(host, pad('right'), 'green');
		await press(host, 'A');
		await press(host, 'down');
		await until(host, pad('right'), "I'm ready");
		await press(host, 'A');
	} else {
		await host.locator('#mp-lobby-name').tap();
		await host.keyboard.type('Rick');
		await host.locator('.mp-swatch', { hasText: 'green' }).tap();
		await host.locator('.mp-phrase', { hasText: "I'm ready" }).tap();
	}
	const name = way === 'gamepad' ? 'AB' : 'Rick';
	await friend.locator('.mp-lobby-player', { hasText: name }).waitFor({ timeout: LOAD_MS });
	await friend.locator('.mp-chat-text', { hasText: "I'm ready" }).waitFor({ timeout: LOAD_MS });
	console.log(`friend sees ${name}, and the phrase`);
	const loaded = async () => {
		for (const page of [host, friend])
			await page.waitForFunction(
				`[...document.querySelectorAll('.mp-lobby-player-state')].filter((e) => e.textContent === 'Loaded').length === 2`,
				undefined,
				{ timeout: LOAD_MS, polling: 500 }
			);
	};
	await loaded();
	console.log('both have the level loaded');
	await host.screenshot({ path: resolve(OUT, `${way}.png`), timeout: 120_000 });

	const pressStart = async () => {
		if (way === 'touch') await host.locator('.mp-lobby-start').tap();
		else if (way === 'gamepad') for (const b of ['B', 'left', 'A'] as const) await press(host, b);
		else for (const k of ['Escape', 'ArrowLeft', 'Enter']) await host.keyboard.press(k);
	};
	let from = Date.now();
	await pressStart();
	if (way === 'again') {
		for (const page of [host, friend]) {
			await page.locator('.mp-lobby-last').waitFor();
			console.log('back:', await page.locator('.mp-lobby-last').textContent());
		}
		await loaded();
		console.log(await host.locator('.mp-lobby-players').innerText());
		await host.screenshot({ path: resolve(OUT, 'again-lobby.png') });
		from = Date.now();
		await pressStart();
	}
	for (const page of [host, friend]) {
		await page.waitForFunction(
			`!document.querySelector('.mp-lobby') && (document.body.dataset.wave ?? '').startsWith('0:') && document.body.dataset.covered !== 'joining'`,
			undefined,
			{ timeout: LOAD_MS, polling: 100 }
		);
		console.log(`in the city at wave 1, ${Date.now() - from} ms after Start`);
	}
	const now = (await worlds()).worlds;
	console.log(JSON.stringify(now));
	if (now.length !== 1 || now[0]!.lobby || now[0]!.playing !== 2) throw new Error('not one world');
	await host.screenshot({ path: resolve(OUT, `${way}-in.png`), timeout: 120_000 });
	console.log(`${way} alone: passed`);
} catch (error) {
	console.error(error);
	for (const [i, page] of browser
		.contexts()
		.flatMap((c) => c.pages())
		.entries())
		await page
			.screenshot({ path: resolve(OUT, `${way}-failed-${i}.png`), timeout: 60_000 })
			.catch(() => {});
	code = 1;
} finally {
	await browser.close();
	await server.close();
	await site.close();
}
process.exit(code);
