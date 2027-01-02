// Deterministic screenshots of the real built game (#107).
//
// The game's every moving part — flight, chase camera, battle backdrop,
// afterburner flicker, glTF animation — runs on Babylon's frame delta, which
// is `performance.now()` between `requestAnimationFrame` calls, and every
// random layout is already seeded. So the game needs no capture switch:
// Playwright's fake clock owns both, and steps the page one 16 ms frame at a
// time. Frame N of a shot is then the same frame on every run, and nothing
// about it reaches a friend's build.
import type { Browser } from 'playwright';
import { profileOptions, type Profile } from '../release/devices.ts';
import {
	BACKDROP_SETTLED,
	BREACH_SETTLED,
	CITY_PROPS_SETTLED,
	settleWithin
} from '../../src/render/settle.ts';
import { readTouchControls, touchLayoutProblems } from './touchLayout.ts';
import { noCard } from './noCard.ts';
import { answerRelay, type Scores, type Servers } from '../release/relay.ts';
import { HELD_LOCK } from './heldLock.ts';
import { UNDRAWN } from './undrawn.ts';

/** What the menu's build line reads in every shot (#936). */
export const FIXED_BUILD_LABEL = 'Build 412 · Dec 12 02:41';

/** One frame of fake time: the clock fires `requestAnimationFrame` every 16 ms. */
export const FRAME_MS = 16;

export interface Step {
	/** Wait until this many frames have rendered (counted from the first). */
	frame: number;
	/** Keys to press (down then up) once that frame is reached. */
	press?: string[];
	/** Keys to hold down from that frame on. */
	down?: string[];
	/** Keys held by an earlier `down` to let go at that frame (#1496). */
	up?: string[];
	/** Moves the mouse there once that frame is reached: a fraction of the viewport's width and height (#983). */
	mouse?: { x: number; y: number };
	/** Taps the centre of this element once that frame is reached: a phone's press (#1430). */
	tap?: string;
	/** Clicks the centre of this element with the mouse once that frame is reached: a desktop's press (#2012). */
	click?: string;
	/**
	 * Sets synthetic in-memory files on hidden `<input type="file">` controls once
	 * that frame is reached (#3744): lets shots show filled music slots with zero
	 * audio files in the repo.
	 */
	files?: { selector: string; name: string; mimeType?: string }[];
	/**
	 * One finger on the canvas (#1472): a point (a fraction of the viewport's
	 * width and height) lands it the first time and drags it after; 'up' lifts it.
	 * `{ at }` lands it on the centre of that element (#1477: a finger on the radar).
	 */
	touch?: { x: number; y: number } | { at: string } | 'up';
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
	/**
	 * Fake time per frame, if not one 16 ms rAF tick (#287). A longer frame
	 * jumps the clock (`fastForward`) so one frame renders where `runFor` would
	 * render several: the game's fixed-step core catches up, so the shot needs
	 * a third of the frames, and under SwiftShader frames are the cost.
	 */
	frameMs?: number;
	/** The device it is shot as (#1430, tools/release/devices.ts); the desktop window if unset. */
	device?: Profile;
	/**
	 * A friend's locked device (#1597): no Restart pass, no Experimental section.
	 * Unset, the shot runs on an unlocked device, as David sees it.
	 */
	locked?: boolean;
}

/** Marks the page's device unlocked before any script runs (#1597, core/devDevice DEV_KEY). */
export const UNLOCK_DEVICE = `try { localStorage.setItem('robotech.dev', '1'); } catch (e) {}`;

/** The part of a Playwright page `stepTo` drives; narrow so a test can stand in for it. */
export interface SteppedPage {
	evaluate(expression: string): Promise<unknown>;
	clock: { runFor(ms: number): Promise<unknown>; fastForward(ms: number): Promise<unknown> };
}

const frames = async (page: SteppedPage): Promise<number> =>
	Number((await page.evaluate('globalThis.__robotechFrames ?? 0')) ?? 0);

/**
 * How long a shot may go without drawing a new frame before it counts as
 * stuck (#1203). The first frame compiles the scene's shaders: ~10 s for the
 * heaviest city shot here, ~5x that on CI's slowest runner, so 90 s.
 */
export const STALL_MS = 90_000;

/**
 * Advances fake time one frame at a time until `target` frames have rendered.
 *
 * Two different failures (#1203): `stuck` means no new frame for `STALL_MS`,
 * a page that has stopped drawing; `too slow` means it was still drawing when
 * the shot's whole budget ran out. Before, any shot past its budget was
 * "stuck", so a heavy city shot on a slow runner read as a hang.
 */
export async function stepTo(
	page: SteppedPage,
	target: number,
	deadline: number,
	frameMs = FRAME_MS,
	now: () => number = Date.now
): Promise<void> {
	let last = -1;
	let lastAt = now();
	for (;;) {
		const n = await frames(page);
		if (n === target) return;
		if (n > target) throw new Error(`overshot: frame ${n}, wanted ${target}`);
		const t = now();
		if (n !== last) {
			last = n;
			lastAt = t;
		}
		if (t - lastAt > STALL_MS) {
			throw new Error(
				`stuck at frame ${n}, wanted ${target}: no new frame in ${STALL_MS / 1000} s`
			);
		}
		if (t > deadline) {
			throw new Error(
				`too slow: frame ${n} of ${target} when the shot's budget ran out, still drawing`
			);
		}
		if (frameMs === FRAME_MS) await page.clock.runFor(FRAME_MS);
		else await page.clock.fastForward(frameMs);
	}
}

/**
 * Each shot's capture budget, scaled to the frames it steps (#150). A flat
 * 180 s let the 60-frame deck shot time out on a slow runner (~3.2 s a frame)
 * while a 10-frame shot had ten times the room it needed.
 *
 * Doubled from 7 s a frame in #1203: a city frame costs ten sky frames
 * (city-towers 84 s for 12 frames where boost took 41 s for 50), and CI's
 * runners differ by 2x (city-guardian 55 s to 117 s), so city-towers, 65 to
 * 84 s on a fast runner, ran past its 114 s on a slow one while still
 * drawing. A page that stops drawing still fails within `STALL_MS`.
 */
export const DEADLINE_BASE_MS = 60_000;
export const DEADLINE_PER_FRAME_MS = 14_000;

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
export function waitForBackdrop(
	page: { evaluate(expression: string): Promise<unknown> },
	timeoutMs = BACKDROP_WAIT_MS,
	pollMs = 100
): Promise<boolean> {
	return waitForFlag(page, BACKDROP_SETTLED, timeoutMs, pollMs);
}

/**
 * The frame the capture waits on the breach's painted city (#201 review): it
 * queues its four texture jobs one a frame from the first frame, so by frame 5
 * all are painting, and their uploads finish in real time. Waiting here, before
 * any shot's input and its shot frame, keeps a slow runner from catching the
 * placeholder. No shot's inputs or frames move.
 */
export const BREACH_WAIT_FRAME = 5;

/** Where a shot waits for the breach, or null if it ends before the jobs are queued. */
export function breachWaitFrame(shot: Pick<Shot, 'frame' | 'steps'>): number | null {
	const early = (shot.steps ?? []).some((step) => step.frame < BREACH_WAIT_FRAME);
	return shot.frame >= BREACH_WAIT_FRAME && !early ? BREACH_WAIT_FRAME : null;
}

/** Waits in real time for a flag the game raises on window; false on timeout. */
export async function waitForFlag(
	page: { evaluate(expression: string): Promise<unknown> },
	flag: string,
	timeoutMs = BACKDROP_WAIT_MS,
	pollMs = 100
): Promise<boolean> {
	let stop = false;
	// Polled from node with node's timers: the page's own are the fake clock's.
	const raised = (async () => {
		while (!stop) {
			if ((await page.evaluate(`globalThis.${flag} === true`)) === true) return;
			await new Promise((resolve) => setTimeout(resolve, pollMs));
		}
	})();
	const settled = await settleWithin(raised, timeoutMs);
	stop = true;
	return settled;
}

/**
 * Steps to the breach's frame and waits for its textures; false on timeout.
 *
 * The flag is read before the steps too (#3898). A city has only the old dark
 * plane, whose flag is up at boot, so there is nothing to wait for; asked only
 * after the frames, a page too busy drawing them to answer on a slow runner
 * read as a breach that never loaded.
 */
export async function settleBreach(
	page: { evaluate(expression: string): Promise<unknown> },
	step: () => Promise<void>,
	timeoutMs = BACKDROP_WAIT_MS,
	pollMs = 100
): Promise<boolean> {
	const already = (await page.evaluate(`globalThis.${BREACH_SETTLED} === true`)) === true;
	await step();
	return already || waitForFlag(page, BREACH_SETTLED, timeoutMs, pollMs);
}

export interface Captured {
	png: Buffer;
	errors: string[];
	/** The strip's frames (`CaptureOptions.strip`), in order; empty without one. */
	strip: Buffer[];
	/** What the page says for a headless check on the shot frame: `document.body.dataset`. */
	said: Record<string, string>;
	/**
	 * A phone shot's touch controls that are off the screen or overlap
	 * (touchLayout.ts, #1430), one line each; empty when they are fine or the
	 * shot is not a phone's.
	 */
	layout: string[];
	/** What `CaptureOptions.probe` gave on the shot frame (#1650); undefined without one. */
	probed?: unknown;
	/**
	 * A city shot's real-time wait for its props (CITY_PROPS_SETTLED), in ms,
	 * capped at BACKDROP_WAIT_MS on a timeout (#1692: the margin, in the report).
	 */
	propsMs?: number;
	/** The waits that ran out with their load still going, also in `errors`; empty when the scene was whole. */
	unsettled: string[];
}

/** What `npm run shot` (#1315) asks of a capture beyond the visual check's. */
export interface CaptureOptions {
	/** Frames before the shot's own to screenshot too, ascending: a strip of motion. */
	strip?: readonly number[];
	/** False shoots the 3D canvas alone, no HUD over it (default true: the page). */
	hud?: boolean;
	viewport?: { width: number; height: number };
	/**
	 * Shoots the page while it loads (#4202): no model ever arrives, so the load
	 * never ends, and the shot is taken once this element holds words. No frame is
	 * ever drawn there, so the shot's `frame` and `steps` count for nothing.
	 */
	loading?: string;
	/** An expression the page evaluates on the shot frame, after the screenshot (#1650, the shadow check). */
	probe?: string;
	/** True drops the reduced-motion preference (`npm run shot -- --motion`, #2277); reduce by default. */
	motion?: boolean;
	/**
	 * True draws no frame and takes no screenshot (undrawn.ts, #2593): `png` is
	 * empty and a strip is refused. For a `probe` that reads the scene.
	 */
	undrawn?: boolean;
	/** What the title's server list is told (#4495); no servers by default. */
	servers?: Servers;
	/** What the title's Top scores panel is told (#4496); sample rows by default. */
	scores?: Scores;
	/** How long each load the capture waits on may take, in ms (default BACKDROP_WAIT_MS). */
	settleMs?: number;
}

export async function capture(
	browser: Browser,
	baseUrl: string,
	shot: Shot,
	timeoutMs = shotDeadlineMs(shot),
	opts: CaptureOptions = {}
): Promise<Captured> {
	if (opts.undrawn && opts.strip?.length) throw new Error('An undrawn capture has no strip');
	const device = profileOptions(shot.device ?? 'desktop');
	const context = await browser.newContext({
		...device,
		viewport: opts.viewport ?? device.viewport ?? { width: 1280, height: 720 },
		reducedMotion: opts.motion ? 'no-preference' : 'reduce'
	});
	const errors: string[] = [];
	const unsettled: string[] = [];
	const settleMs = opts.settleMs ?? BACKDROP_WAIT_MS;
	const late = (what: string, risk: string) => {
		unsettled.push(what);
		errors.push(`${what} not settled after ${settleMs} ms: the shot may ${risk}`);
	};
	try {
		const page = await context.newPage();
		page.on('console', (m) => {
			if (m.type() === 'error') errors.push(m.text());
		});
		page.on('pageerror', (e) => errors.push(e.message));
		if (!shot.locked) await page.addInitScript(UNLOCK_DEVICE);
		await page.addInitScript(HELD_LOCK);
		if (opts.undrawn) await page.addInitScript(UNDRAWN);
		// The title's server list (#2258) and Top scores (#4496): fixed relay answers, the same every run.
		await answerRelay(page, opts.servers, opts.scores);
		// Paused from the first script on: no frame renders until stepped.
		await page.clock.install({ time: 0 });
		await page.clock.pauseAt(1000);
		if (opts.loading) await page.route(/\.glb(\?|$)/, () => {});
		// The game's own frames, not the biome card's black, unless the shot asks for the card (#2021).
		await page.goto(`${baseUrl}?${noCard(shot.query ?? '')}`, { waitUntil: 'load' });
		if (opts.loading) {
			const words = `!!document.querySelector(${JSON.stringify(opts.loading)})?.textContent.trim()`;
			// Polled from node: the page's own timers are the fake clock's.
			const until = Date.now() + settleMs;
			while (!(await page.evaluate(words))) {
				if (Date.now() > until) throw new Error(`no words in ${opts.loading} while loading`);
				await new Promise((resolve) => setTimeout(resolve, 100));
			}
			const png = await page.screenshot({ animations: 'disabled', caret: 'hide' });
			return { png, errors, strip: [], said: {}, layout: [], unsettled };
		}
		const deadline = Date.now() + timeoutMs;
		if (!(await waitForBackdrop(page, settleMs))) late('backdrop', 'catch it loading');
		// Macross City's prop kits (#318) load after the city: wait for them too.
		let propsMs: number | undefined;
		if (/(^|&)biome=city(&|$)/.test(shot.query ?? '')) {
			const waited = Date.now();
			const settled = await waitForFlag(page, CITY_PROPS_SETTLED, settleMs);
			propsMs = Date.now() - waited;
			if (!settled) late('city props', 'miss them');
		}
		await page.locator('#scene').focus();
		const breachAt = breachWaitFrame(shot);
		if (breachAt !== null) {
			const step = () => stepTo(page, breachAt, deadline, shot.frameMs);
			if (!(await settleBreach(page, step, settleMs))) late('breach', 'catch its placeholder');
		}
		const strip: Buffer[] = [];
		const stripAt = [...(opts.strip ?? [])].filter((f) => f < shot.frame && f > (breachAt ?? 0));
		const snap = async (): Promise<Buffer> => {
			// The build line (#936) names the commit and its time, which change on
			// every merge: the shot shows a fixed one, so baselines do not churn.
			await page.evaluate(`(() => {
				const label = document.querySelector('#build-label');
				if (label) label.textContent = ${JSON.stringify(FIXED_BUILD_LABEL)};
			})()`);
			// No HUD: every element over the canvas hidden for the shot, the canvas alone.
			if (opts.hud === false)
				await page.evaluate(`(() => {
					if (document.querySelector('#shot-no-hud')) return;
					const style = document.createElement('style');
					style.id = 'shot-no-hud';
					style.textContent = 'body > :not(main):not(script):not(style), main > :not(#scene) { visibility: hidden !important; }';
					document.head.append(style);
				})()`);
			return page.screenshot({ animations: 'disabled', caret: 'hide' });
		};
		// Steps to `frame`, shooting every strip frame on the way.
		const reach = async (frame: number) => {
			while (stripAt.length && stripAt[0]! <= frame) {
				await stepTo(page, stripAt.shift()!, deadline, shot.frameMs);
				strip.push(await snap());
			}
			await stepTo(page, frame, deadline, shot.frameMs);
		};
		// The finger the touch steps drive, raw over CDP: Playwright's touchscreen only taps.
		const cdp = (shot.steps ?? []).some((s) => s.touch) ? await context.newCDPSession(page) : null;
		let touching = false;
		for (const step of shot.steps ?? []) {
			await reach(step.frame);
			if (step.touch && cdp) {
				const size = page.viewportSize() ?? { width: 1280, height: 720 };
				const up = step.touch === 'up';
				const type = up ? 'touchEnd' : touching ? 'touchMove' : 'touchStart';
				let point: { x: number; y: number } | null = null;
				if (step.touch !== 'up' && 'at' in step.touch) {
					const box = await page.locator(step.touch.at).boundingBox();
					if (!box) throw new Error(`nothing to touch at ${step.touch.at} on frame ${step.frame}`);
					point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
				} else if (step.touch !== 'up')
					point = { x: step.touch.x * size.width, y: step.touch.y * size.height };
				const touchPoints = point ? [{ ...point, id: 1 }] : [];
				await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
				touching = !up;
			}
			for (const key of step.press ?? []) await page.keyboard.press(key);
			for (const key of step.down ?? []) await page.keyboard.down(key);
			for (const key of step.up ?? []) await page.keyboard.up(key);
			if (step.mouse) {
				const size = page.viewportSize() ?? { width: 1280, height: 720 };
				await page.mouse.move(step.mouse.x * size.width, step.mouse.y * size.height);
			}
			if (step.tap) {
				// By the element's box, not locator.tap: Playwright's actionability
				// waits ride requestAnimationFrame, which the fake clock holds.
				const box = await page.locator(step.tap).boundingBox();
				if (!box) throw new Error(`nothing to tap at ${step.tap} on frame ${step.frame}`);
				await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
			}
			if (step.click) {
				// Below a scrolled panel's fold (the menu's, #2445) there is nothing under the mouse.
				await page
					.locator(step.click)
					.evaluate((element) => element.scrollIntoView({ block: 'nearest' }));
				const box = await page.locator(step.click).boundingBox();
				if (!box) throw new Error(`nothing to click at ${step.click} on frame ${step.frame}`);
				await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
			}
			for (const file of step.files ?? []) {
				await page.locator(file.selector).setInputFiles({
					name: file.name,
					mimeType: file.mimeType ?? 'audio/mpeg',
					buffer: Buffer.alloc(16)
				});
			}
		}
		await reach(shot.frame);
		// Nothing was drawn, so there is no picture to wait for. That wait is what
		// timed out at random when the last frame was still drawn (#2614).
		const png = opts.undrawn ? Buffer.alloc(0) : await snap();
		const said = (await page.evaluate('({ ...document.body.dataset })')) as Record<string, string>;
		const layout =
			shot.device === 'phone' ? touchLayoutProblems(await readTouchControls(page)) : [];
		const probed = opts.probe ? await page.evaluate(opts.probe) : undefined;
		return {
			png,
			errors,
			strip,
			said,
			layout,
			unsettled,
			...(opts.probe ? { probed } : {}),
			...(propsMs !== undefined ? { propsMs } : {})
		};
	} finally {
		await context.close();
	}
}
