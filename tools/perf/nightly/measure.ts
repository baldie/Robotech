// One fresh load of one scene from one build (#3865), on the graphics card.
//
// A still view is held on the real clock, uncapped, and its frame time read
// back, as `npm run perf:city` does. A fight is stepped 17 ms of fake time a
// frame with its keys on fixed frames, so a slow build plays the same fight as
// a fast one, and each frame's main-thread work is timed inside the page.
import { createHash } from 'node:crypto';
import type { Browser, Page } from 'playwright';
import { CITY_PROPS_SETTLED } from '../../../src/render/settle.ts';
import { waitForFrames } from '../../release/frames.ts';
import { waitForBackdrop, waitForFlag } from '../../visual/capture.ts';
import { noCard } from '../../visual/noCard.ts';
import type { PerfSample } from '../city.ts';
import type { Load } from './judge.ts';
import type { Scene } from './scenes.ts';

/** What the page says of itself; the caller adds how busy the PC was. */
type PageLoad = Omit<Load, 'busy'>;

const VIEW = { width: 1920, height: 1080 };
/** Kits and insides stream in over the first seconds; then what is timed. */
const SETTLE_MS = 4000;
const SAMPLE_MS = 3000;
/** One frame of a fight: a 60 Hz step each, as in play. */
const FRAME_MS = 17;
const WAIT_MS = 60_000;
/** Real time between frames under the loading card: the graphics card's compiler works in it, not in the fake clock's. */
const COMPILE_MS = 20;

// Strings run in the page: tools have no DOM types.
const REAL_CLOCK = `window.__realNow = performance.now.bind(performance);`;
/**
 * After the fake clock is in: the game's own clock still moves inside a frame,
 * so work under a time budget can run out as in play (#2704), and each frame's
 * callback is timed on the real one.
 */
const TIMED_FRAMES = `(() => {
	const fake = performance.now.bind(performance);
	let base = -1, at = 0;
	performance.now = () => {
		const b = fake();
		if (b !== base) { base = b; at = window.__realNow(); }
		return b + Math.min(window.__realNow() - at, ${FRAME_MS - 1});
	};
	const raf = window.requestAnimationFrame;
	window.__work = [];
	window.requestAnimationFrame = (f) => raf.call(window, (t) => {
		const from = window.__realNow();
		try { f(t); } finally { window.__work.push(window.__realNow() - from); }
	});
})()`;
/** Waits for the card to finish the frame, then hands over its work and the steps it played. */
const FRAME = `(() => {
	const gl = document.querySelector('#scene').getContext('webgl2');
	gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
	const work = window.__work;
	window.__work = [];
	return { work, play: globalThis.__robotechPerf.play.take() };
})()`;
const RENDERER = `(() => {
	const gl = document.querySelector('#scene').getContext('webgl2');
	const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
	return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'no WebGL 2';
})()`;

async function still(page: Page, url: string): Promise<PageLoad> {
	await page.goto(url, { waitUntil: 'load' });
	const notReady = await waitForFrames(page, 30, WAIT_MS);
	if (notReady) throw new Error(notReady);
	await page.waitForFunction('globalThis.__robotechPerf');
	await page.waitForTimeout(SETTLE_MS);
	await page.evaluate('globalThis.__robotechPerf.reset()');
	await page.waitForTimeout(SAMPLE_MS);
	const s = (await page.evaluate('globalThis.__robotechPerf.sample()')) as PerfSample;
	return {
		renderer: String(await page.evaluate(RENDERER)),
		frame: s.intervalMs.p50,
		also: {
			p95: s.intervalMs.p95,
			cpu: s.loopMs,
			...(s.gpuMs === null ? {} : { gpu: s.gpuMs }),
			draws: s.drawCalls,
			triangles: s.triangles
		}
	};
}

/**
 * Plays the loading card out, as a player gets it (#4269): what it compiles behind the black was
 * else compiled in the timed fight. The run's clock starts as it opens, so every load starts alike.
 */
export async function openCard(
	page: Pick<Page, 'evaluate' | 'waitForTimeout'> & {
		readonly clock: Pick<Page['clock'], 'fastForward'>;
	},
	waitMs = WAIT_MS
): Promise<void> {
	const until = Date.now() + waitMs;
	while ((await page.evaluate('document.body.dataset.card')) !== 'open') {
		if (Date.now() > until) throw new Error('the loading card never opened');
		await page.clock.fastForward(FRAME_MS);
		await page.waitForTimeout(COMPILE_MS);
	}
	const ready = await page.evaluate('document.body.dataset.biomeReady');
	if (ready !== 'ready') throw new Error(`the loading card gave up waiting: ${String(ready)}`);
}

async function fight(page: Page, url: string, scene: Scene): Promise<PageLoad> {
	await page.addInitScript(REAL_CLOCK);
	await page.clock.install({ time: 0 });
	await page.clock.pauseAt(1000);
	await page.addInitScript(TIMED_FRAMES);
	await page.goto(url, { waitUntil: 'load' });
	if (!(await waitForBackdrop(page))) throw new Error('the backdrop never loaded');
	if (/biome=(city|earth)/.test(scene.query) && !(await waitForFlag(page, CITY_PROPS_SETTLED)))
		throw new Error('the props never loaded');
	await page.waitForFunction('globalThis.__robotechPerf');
	await openCard(page);
	await page.locator('#scene').focus();
	await page.mouse.move(VIEW.width / 2, VIEW.height / 2);
	await page.evaluate('window.__work = []; globalThis.__robotechPerf.play.watch(true)');
	const frames: number[] = [];
	const marks: { name: string; from: number; to: number }[] = [];
	const lines: string[] = [];
	for (const part of scene.parts!) {
		for (const key of part.keys ?? [])
			await (key[0] === '+' ? page.keyboard.down(key.slice(1)) : page.keyboard.up(key.slice(1)));
		// Read the marks against the timed frames alone: the warm-up is not kept.
		const from = frames.length;
		for (let i = 0; i < part.frames; i++) {
			await page.clock.fastForward(FRAME_MS);
			const f = (await page.evaluate(FRAME)) as { work: number[]; play: string[] };
			if (f.work.length !== 1) throw new Error(`${f.work.length} frames drawn in one step`);
			lines.push(...f.play);
			if (part.name) frames.push(f.work[0]!);
		}
		if (part.name) marks.push({ name: part.name, from, to: frames.length });
	}
	const s = (await page.evaluate('globalThis.__robotechPerf.sample()')) as PerfSample;
	return {
		renderer: String(await page.evaluate(RENDERER)),
		frames,
		marks,
		lines,
		play: createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 12),
		also: { draws: s.drawCalls, triangles: s.triangles }
	};
}

/** One load: a browser context of its own, so nothing is left from the last. */
export async function loadScene(browser: Browser, base: string, scene: Scene): Promise<PageLoad> {
	const context = await browser.newContext({
		viewport: VIEW,
		deviceScaleFactor: 1,
		reducedMotion: 'no-preference'
	});
	try {
		const page = await context.newPage();
		page.setDefaultTimeout(WAIT_MS);
		const errors: string[] = [];
		page.on('pageerror', (e) => errors.push(e.message));
		// A fight plays the loading card first; a still view waits on the real clock instead.
		const words = scene.parts ? 'perf=on&biomecard=on' : 'perf=hold';
		const url = `${base}?${noCard(`${scene.query}&${words}`)}`;
		const load = await (scene.parts ? fight(page, url, scene) : still(page, url));
		if (errors.length) throw new Error(`the game threw: ${errors[0]}`);
		return load;
	} finally {
		await context.close();
	}
}
