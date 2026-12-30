// The frame-time trend's measurement (#1431): the built game flies one fixed,
// seeded route on Playwright's fake clock, as the visual check steps it
// (tools/visual/capture.ts), while the real time each frame costs is timed
// from outside the page. The fake clock owns the page's `performance.now()`,
// so the game cannot time itself here: each frame is timed in Node, from the
// clock step that runs its `requestAnimationFrame` to a 1-pixel read of the
// canvas that waits for the GPU (SwiftShader on a runner) to finish drawing it.
// That adds a constant round trip to every frame, which a trend can carry.
//
// The route is the same frames on every machine: the visual check's city
// (seed 5), no intro, the throttle opened from the canvas centre and a held
// left turn (the release boot check's flight), boost from the second second.
// What changes between runs is only how long each frame takes, and how many
// draw calls and active meshes the game asks for (render/perfProbe, `?perf=on`).
import type { Browser, BrowserContextOptions, Page } from 'playwright';
import { BACKDROP_WAIT_MS, waitForBackdrop, waitForFlag } from '../visual/capture.ts';
import { CITY_PROPS_SETTLED } from '../../src/render/settle.ts';
import { PHONE } from '../release/devices.ts';
import { noCard } from '../visual/noCard.ts';

/**
 * Bumped whenever the route or the way it is timed changes: runs only compare
 * within one. 2 (#3260): the same 30 s in 300 frames of 100 ms, not 600 of 50.
 */
export const ROUTE_VERSION = 2;

export const ROUTE_QUERY = 'biome=city&cityseed=5&intro=0&perf=on';

/**
 * The route's id in the store (#1808). The standard route (desktop, no remote
 * craft) is ROUTE_VERSION; each phone or remote-craft variant has an id of its
 * own, so a run only ever compares with the same variant: 1000 + 100 for the
 * phone + the number of remote craft.
 */
export function routeId(o: Pick<RouteOptions, 'phone' | 'ghosts'>): number {
	const ghosts = o.ghosts ?? 0;
	if (!o.phone && !ghosts) return ROUTE_VERSION;
	return 1000 + (o.phone ? 100 : 0) + ghosts;
}

export interface RouteOptions {
	/** Fake seconds flown. */
	seconds: number;
	/**
	 * Fake ms per rendered frame. 16 is one rAF tick; a longer step jumps the
	 * clock and the fixed 60 Hz core catches up, so the same 30 s of play renders
	 * fewer frames (a city frame under SwiftShader is the cost on a runner).
	 */
	frameMs: number;
	/** Frames rendered before timing starts: the first compiles shaders and streams kits in. */
	warmup: number;
	viewport: { width: number; height: number };
	/** Flown as the Pixel 7 phone (tools/release/devices.ts, #1808) instead of a desktop window. */
	phone?: boolean;
	/** Scripted remote craft flown round the player (`?mpghosts=N`, #1808): 0 to 7, none by default. */
	ghosts?: number;
	/** Also take the on-device frame capture over the timed frames (#1993, ui/perfCapture). */
	capture?: boolean;
	/** Flown as David's unlocked device, his session recorded or not (#3864, timingsCost.ts). Absent: a friend's. */
	timings?: 'dry' | 'off';
}

/**
 * 300 frames, not more: a slow GitHub runner takes about 4 s a frame, so 600
 * overran the `Perf trend` job's 40 minutes and recorded nothing (#3260).
 */
export const DEFAULT_ROUTE: RouteOptions = {
	seconds: 30,
	frameMs: 100,
	warmup: 10,
	viewport: { width: 1280, height: 720 }
};

/** The frames a route renders after its warm-up. */
export function routeFrames(o: Pick<RouteOptions, 'seconds' | 'frameMs'>): number {
	return Math.max(1, Math.round((o.seconds * 1000) / o.frameMs));
}

export interface RouteResult {
	/** Real ms per frame, in order. */
	frameMs: number[];
	drawCalls: number;
	activeMeshes: number;
	renderer: string;
	errors: string[];
	/** The frame capture's snapshot line, as the phone gives it (#1993), when asked for. */
	capture?: Record<string, unknown>;
	/** What the session's recorder has, when it ran (#3864). */
	session?: unknown;
}

interface Probe {
	reset(): void;
	sample(): { drawCalls: number; activeMeshes: number };
}

// Strings run in the page: tools have no DOM types.
const FRAMES = 'globalThis.__robotechFrames ?? 0';
const SYNC = `(() => {
	const c = document.querySelector('#scene');
	const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
	if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
	return true;
})()`;
const RENDERER = `(() => {
	const c = document.querySelector('#scene');
	const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
	const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
	return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
})()`;

/** Steps one frame of fake time and returns the real ms it took to draw. */
async function timedFrame(page: Page, frameMs: number): Promise<number> {
	const before = Number(await page.evaluate(FRAMES));
	const t0 = performance.now();
	if (frameMs === 16) await page.clock.runFor(16);
	else await page.clock.fastForward(frameMs);
	await page.evaluate(SYNC);
	const ms = performance.now() - t0;
	const after = Number(await page.evaluate(FRAMES));
	if (after !== before + 1)
		throw new Error(`expected one frame per step, got ${after - before} (frame ${after})`);
	return ms;
}

export async function flyRoute(
	browser: Browser,
	baseUrl: string,
	o: RouteOptions = DEFAULT_ROUTE,
	log: (line: string) => void = () => {}
): Promise<RouteResult> {
	const device: BrowserContextOptions = o.phone
		? { ...PHONE, reducedMotion: 'reduce' }
		: { viewport: o.viewport, deviceScaleFactor: 1, reducedMotion: 'reduce' };
	const context = await browser.newContext(device);
	const errors: string[] = [];
	try {
		const page = await context.newPage();
		page.on('console', (m) => {
			if (m.type() === 'error') errors.push(m.text());
		});
		page.on('pageerror', (e) => errors.push(e.message));
		page.setDefaultTimeout(180_000);
		await page.clock.install({ time: 0 });
		await page.clock.pauseAt(1000);
		const ghosts = o.ghosts ? `&mpghosts=${o.ghosts}` : '';
		if (o.timings) await page.addInitScript(`localStorage.setItem('robotech.dev', '1')`);
		const timings = o.timings ? `&timings=${o.timings}` : '';
		await page.goto(`${baseUrl}?${noCard(ROUTE_QUERY + ghosts + timings)}`, {
			waitUntil: 'load',
			timeout: 180_000
		});
		if (!(await waitForBackdrop(page)))
			errors.push(`backdrop not settled after ${BACKDROP_WAIT_MS} ms`);
		if (!(await waitForFlag(page, CITY_PROPS_SETTLED)))
			errors.push(`city props not settled after ${BACKDROP_WAIT_MS} ms`);
		await page.locator('#scene').focus();
		const size = page.viewportSize() ?? o.viewport;
		await page.mouse.move(size.width / 2, size.height / 2);
		// The first frames compile every shader: untimed.
		for (let i = 0; i < o.warmup; i++) await timedFrame(page, o.frameMs);
		const renderer = String(await page.evaluate(RENDERER));
		const probed = await page.evaluate('!!globalThis.__robotechPerf');
		if (!probed) throw new Error('no frame probe on the page (?perf=on did not install it)');
		// Throttle open (↑, #920 / #3396), a held left turn (A in Fighter, #908).
		await page.keyboard.down('ArrowUp');
		await page.keyboard.down('KeyA');
		await page.evaluate('globalThis.__robotechPerf.reset()');
		if (o.capture) await page.evaluate('globalThis.__robotechCapture.start()');
		const total = routeFrames(o);
		const boostAt = Math.round(2000 / o.frameMs);
		const frameMs: number[] = [];
		for (let i = 0; i < total; i++) {
			if (i === boostAt) {
				await page.keyboard.up('ArrowUp');
				await page.keyboard.down('ShiftLeft');
			}
			frameMs.push(await timedFrame(page, o.frameMs));
			if ((i + 1) % 100 === 0) log(`  frame ${i + 1}/${total}`);
		}
		const sample = (await page.evaluate('globalThis.__robotechPerf.sample()')) as ReturnType<
			Probe['sample']
		>;
		const capture = o.capture
			? ((await page.evaluate('globalThis.__robotechCapture.stop()')) as Record<string, unknown>)
			: undefined;
		const session = await page.evaluate('globalThis.__robotechTimings?.() ?? null');
		return {
			...(capture ? { capture } : {}),
			...(session ? { session } : {}),
			frameMs,
			drawCalls: sample.drawCalls,
			activeMeshes: sample.activeMeshes,
			renderer,
			errors
		};
	} finally {
		await context.close();
	}
}
