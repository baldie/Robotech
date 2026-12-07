// Deterministic screenshots of the real built game (#107).
//
// The game's every moving part — flight, chase camera, battle backdrop,
// afterburner flicker, glTF animation — runs on Babylon's frame delta, which
// is `performance.now()` between `requestAnimationFrame` calls, and every
// random layout is already seeded. So the game needs no capture switch:
// Playwright's fake clock owns both, and steps the page one 16 ms frame at a
// time. Frame N of a shot is then the same frame on every run, and nothing
// about it reaches a friend's build.
import type { Browser, Page } from 'playwright';
import { BACKDROP_SETTLED, settleWithin } from '../../src/render/settle.ts';

/** One frame of fake time: the clock fires `requestAnimationFrame` every 16 ms. */
export const FRAME_MS = 16;

export interface Step {
	/** Wait until this many frames have rendered (counted from the first). */
	frame: number;
	/** Keys to press (down then up) once that frame is reached. */
	press?: string[];
	/** Keys to hold down from that frame on. */
	down?: string[];
}

export interface Shot {
	/** File name stem of the baseline. */
	name: string;
	/** What it guards, for the report. */
	about: string;
	/** Query string after `?`, empty for a friend's default URL. */
	query: string;
	/** Input along the way, in frame order. */
	steps?: Step[];
	/** The frame the screenshot is taken on. */
	frame: number;
}

/** What src/ui/ready.ts puts on window; restated because tools have no DOM types. */
interface ReadyFlags {
	__robotechReady?: boolean;
	__robotechFrames?: number;
}

const frames = (page: Page): Promise<number> =>
	page.evaluate(() => (globalThis as ReadyFlags).__robotechFrames ?? 0);

/** Advances fake time one frame at a time until `target` frames have rendered. */
async function stepTo(page: Page, target: number, deadline: number): Promise<void> {
	for (;;) {
		const n = await frames(page);
		if (n === target) return;
		if (n > target) throw new Error(`overshot: frame ${n}, wanted ${target}`);
		if (Date.now() > deadline) throw new Error(`stuck at frame ${n}, wanted ${target}`);
		await page.clock.runFor(FRAME_MS);
	}
}

/**
 * Each shot's capture deadline, scaled to the frames it steps (#150). A flat
 * 180 s let the 60-frame deck shot time out on a slow runner (~3.2 s a frame)
 * while a 10-frame shot had ten times the room it needed.
 */
export const DEADLINE_BASE_MS = 30_000;
export const DEADLINE_PER_FRAME_MS = 7_000;

export function shotDeadlineMs(shot: Pick<Shot, 'frame'>): number {
	return DEADLINE_BASE_MS + shot.frame * DEADLINE_PER_FRAME_MS;
}

/**
 * How long a shot waits for the backdrop's decorative loads (the Earth's
 * maps) before its first frame. The game never waits for them (#161 review);
 * a shot must, or it would catch them on whatever frame they happened to land.
 * Bounded, so a stalled image costs a shot 8 s, never the whole job.
 */
export const BACKDROP_WAIT_MS = 8_000;

/** Waits in real time for the game's backdrop flag (src/render/settle.ts); false on timeout. */
export async function waitForBackdrop(
	page: { evaluate(expression: string): Promise<unknown> },
	timeoutMs = BACKDROP_WAIT_MS,
	pollMs = 100
): Promise<boolean> {
	let stop = false;
	// Polled from node with node's timers: the page's own are the fake clock's.
	const raised = (async () => {
		while (!stop) {
			if ((await page.evaluate(`globalThis.${BACKDROP_SETTLED} === true`)) === true) return;
			await new Promise((resolve) => setTimeout(resolve, pollMs));
		}
	})();
	const settled = await settleWithin(raised, timeoutMs);
	stop = true;
	return settled;
}

export interface Captured {
	png: Buffer;
	errors: string[];
}

export async function capture(
	browser: Browser,
	baseUrl: string,
	shot: Shot,
	timeoutMs = shotDeadlineMs(shot)
): Promise<Captured> {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 720 },
		deviceScaleFactor: 1,
		reducedMotion: 'reduce'
	});
	const errors: string[] = [];
	try {
		const page = await context.newPage();
		page.on('console', (m) => {
			if (m.type() === 'error') errors.push(m.text());
		});
		page.on('pageerror', (e) => errors.push(e.message));
		// Paused from the first script on: no frame renders until stepped.
		await page.clock.install({ time: 0 });
		await page.clock.pauseAt(1000);
		await page.goto(baseUrl + (shot.query ? `?${shot.query}` : ''), { waitUntil: 'load' });
		const deadline = Date.now() + timeoutMs;
		if (!(await waitForBackdrop(page))) {
			errors.push(
				`backdrop not settled after ${BACKDROP_WAIT_MS} ms: the shot may catch it loading`
			);
		}
		await page.locator('#scene').focus();
		for (const step of shot.steps ?? []) {
			await stepTo(page, step.frame, deadline);
			for (const key of step.press ?? []) await page.keyboard.press(key);
			for (const key of step.down ?? []) await page.keyboard.down(key);
		}
		await stepTo(page, shot.frame, deadline);
		const png = await page.screenshot({ animations: 'disabled', caret: 'hide' });
		return { png, errors };
	} finally {
		await context.close();
	}
}
