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
	__robotechBackdrop?: boolean;
}

/**
 * Waits for `promise` at most `ms` of real time. A rejection counts as
 * settled; a timeout resolves `{ settled: false }` rather than throwing.
 */
export async function settleWithin<T>(
	promise: Promise<T>,
	ms: number
): Promise<{ settled: true; value: T | undefined } | { settled: false }> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<{ settled: false }>((resolve) => {
		timer = setTimeout(() => resolve({ settled: false }), ms);
	});
	const settled = promise.then(
		(value) => ({ settled: true as const, value }),
		() => ({ settled: true as const, value: undefined })
	);
	try {
		return await Promise.race([settled, late]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * How long a shot waits for the backdrop's late assets (the battle's 3D hulls,
 * #155) before it steps its first frame. Play never waits for them; a shot
 * must, or the frame they land on would vary from run to run.
 */
export const BACKDROP_WAIT_MS = 8_000;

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
		// The clock is paused, so no frame renders while this waits in real time.
		// Polled from here: the page's own timers are the fake clock's.
		let waiting = true;
		const backdrop = await settleWithin(
			(async () => {
				while (
					waiting &&
					!(await page.evaluate(() => (globalThis as ReadyFlags).__robotechBackdrop))
				) {
					await new Promise((resolve) => setTimeout(resolve, 100));
				}
			})(),
			BACKDROP_WAIT_MS
		);
		waiting = false;
		if (!backdrop.settled) errors.push(`the backdrop did not settle within ${BACKDROP_WAIT_MS} ms`);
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
