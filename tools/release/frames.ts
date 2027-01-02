// The Playwright half of intro-wait.ts: read a page's frame counter, wait for
// the game to draw, and get through the launch intro by frames rather than
// seconds (#130). Shared by the boot check, the audio check and game cards.
import type { Page } from 'playwright';
import { PROBE_TIMEOUT_MS, type IntroProgress, introWait, withTimeout } from './intro-wait.ts';
import { type PageTrace, shortStall } from './stall.ts';

/** What src/ui/ready.ts puts on window; restated because tools have no DOM types. */
interface ReadyFlags {
	__robotechReady?: boolean;
	__robotechFrames?: number;
}

/**
 * Frames drawn so far. Each probe has its own timeout: page.evaluate has none,
 * so a page whose main thread locked up would otherwise hang until the job is
 * killed (#134).
 */
export function frameCount(page: Page): Promise<number> {
	return withTimeout(
		page.evaluate(() => (globalThis as ReadyFlags).__robotechFrames ?? 0),
		PROBE_TIMEOUT_MS,
		'The page'
	);
}

/**
 * Waits until the game reports `min` drawn frames; returns why it gave up, or null.
 * With a `trace` (#4499) the reason also says where the page was stuck; it
 * never changes what passes.
 */
export async function waitForFrames(
	page: Page,
	min: number,
	timeoutMs: number,
	trace?: PageTrace
): Promise<string | null> {
	try {
		await page.waitForFunction(
			(min) => {
				const g = globalThis as ReadyFlags;
				return g.__robotechReady === true && (g.__robotechFrames ?? 0) >= min;
			},
			min,
			{ timeout: timeoutMs }
		);
		return null;
	} catch {
		const status = await page
			.locator('#loading')
			.textContent()
			.catch(() => null);
		const where = trace ? `. Where it was: ${shortStall(await trace.report())}` : '';
		const reason =
			`The game did not report ${min} rendered frames within ${timeoutMs / 1000}s` +
			(status ? ` (loading line: "${status}")` : '') +
			where;
		// The job log gets it too; the result line is one JSON object on stdout.
		if (where) console.error(reason);
		return reason;
	}
}

/** Polls the frame counter until `decide` says done or fail, or `arrived` says done. */
export async function pollFrames(
	page: Page,
	decide: (p: IntroProgress) => 'wait' | 'done' | 'fail',
	arrived: () => Promise<boolean> = async () => false
): Promise<IntroProgress & { ok: boolean }> {
	const start = Date.now();
	const first = await frameCount(page);
	let seen = first;
	let lastFrameAt = start;
	for (;;) {
		const now = Date.now();
		const n = await frameCount(page);
		if (n !== seen) {
			seen = n;
			lastFrameAt = now;
		}
		const p = { elapsedMs: now - start, frames: n - first, msSinceLastFrame: now - lastFrameAt };
		if (await arrived()) return { ...p, ok: true };
		const verdict = decide(p);
		if (verdict !== 'wait') return { ...p, ok: verdict === 'done' };
		await page.waitForTimeout(250);
	}
}

export function describeProgress(p: IntroProgress): string {
	return (
		`${(p.elapsedMs / 1000).toFixed(0)}s and ${p.frames} frames` +
		(p.msSinceLastFrame > 5_000
			? `, no new frame for ${(p.msSinceLastFrame / 1000).toFixed(0)}s`
			: '')
	);
}

/**
 * The launch intro is the default opening (#65): launch the way a friend does,
 * with one press (a tap on a phone), and wait out the deck shot and the catapult. A build without
 * the intro (?intro=0) has no overlay and is already flying. Returns why it
 * did not reach free flight, or null. `afterPress`, if given, runs between
 * the press and the wait: the audio check listens to the stroke there.
 */
export async function passIntro(
	page: Page,
	afterPress?: () => Promise<void>,
	/** How the launch is pressed: Space, or a phone's tap on the campaign button (#1430, #4495). */
	press: 'key' | 'tap' = 'key'
): Promise<string | null> {
	if ((await page.locator('#intro').count()) === 0) return null;
	if (press === 'tap') {
		// The campaign button, by its box: locator.tap waits on frames a slow machine is late with.
		const box = await page.locator('#campaign').boundingBox();
		if (!box) return 'The title has no campaign button to tap';
		await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
	} else await page.keyboard.press('Space');
	await afterPress?.();
	const intro = await pollFrames(
		page,
		(p) => introWait(p),
		// A string, not a function: tools have no DOM types.
		() =>
			withTimeout(
				page.evaluate("document.body.dataset.intro === 'flight'") as Promise<boolean>,
				PROBE_TIMEOUT_MS,
				'The page'
			)
	);
	return intro.ok
		? null
		: `The launch intro did not reach free flight: ${describeProgress(intro)} after the launch press`;
}
