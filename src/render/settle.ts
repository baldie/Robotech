// Decorative loads never hold up the game (#161 review). The Earth's maps, and
// anything else the backdrop fetches only to look good, pop in when they
// arrive: a stalled image must not leave a friend at the loading screen.
//
// Only the visual capture needs them in before the first frame, for
// determinism. So the scene announces when they have settled, on
// `window.__robotechBackdropSettled`, and the capture waits on that flag, with
// its own timeout (tools/visual/capture.ts waitForBackdrop). The game itself
// never waits, and needs no switch to know it is being captured.
//
// To add a decorative load: put its promise in the list scene.ts hands to
// announceSettled. Failed counts as settled.
//
// The breach's painted city (#195) has a flag of its own, BREACH_SETTLED. Its
// textures paint one a frame after the first frames draw (render/breach/
// textures.ts), so they cannot be in before the first frame like the
// backdrop; the capture steps to the frame where every job has been queued
// and waits on this flag there (capture.ts BREACH_WAIT_FRAME).

export const BACKDROP_SETTLED = '__robotechBackdropSettled';
export const BREACH_SETTLED = '__robotechBreachSettled';
/**
 * Macross City's prop kits (#318), fetched after the city is built
 * (render/city/props.ts). The capture waits on it for a city shot.
 */
export const CITY_PROPS_SETTLED = '__robotechCityPropsSettled';

export interface SettledTarget {
	[BACKDROP_SETTLED]?: boolean;
	[BREACH_SETTLED]?: boolean;
	[CITY_PROPS_SETTLED]?: boolean;
}

/** How often `settleWhileMoving` looks for something new. */
const BEAT_MS = 1000;

/** True if `promise` settles (either way) within `ms`, false if not. Never rejects. */
export function settleWithin(promise: Promise<unknown>, ms: number): Promise<boolean> {
	return new Promise((resolve) => {
		const timer = setTimeout(() => resolve(false), ms);
		const done = () => {
			clearTimeout(timer);
			resolve(true);
		};
		promise.then(done, done);
	});
}

/** The page's own word on whether anybody can see it. */
export interface SeenPage {
	readonly hidden: boolean;
	addEventListener(type: 'visibilitychange', listener: () => void): void;
	removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/**
 * `settleWithin`, but `ms` counts only while the page is seen (#3304): a hidden
 * one draws nothing, so a wait on drawing would run out with nothing to show.
 */
export function settleSeen(
	promise: Promise<unknown>,
	ms: number,
	page: SeenPage | undefined = (globalThis as { document?: SeenPage }).document
): Promise<boolean> {
	if (!page) return settleWithin(promise, ms);
	return new Promise((resolve) => {
		let left = ms;
		let since = 0;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const pause = () => {
			if (timer === undefined) return;
			clearTimeout(timer);
			timer = undefined;
			left -= performance.now() - since;
		};
		const look = () => {
			pause();
			if (page.hidden) return;
			since = performance.now();
			timer = setTimeout(() => end(false), Math.max(0, left));
		};
		const end = (inTime: boolean) => {
			clearTimeout(timer);
			page.removeEventListener('visibilitychange', look);
			resolve(inTime);
		};
		page.addEventListener('visibilitychange', look);
		look();
		promise.then(
			() => end(true),
			() => end(true)
		);
	});
}

/**
 * `settleWithin`, but `ms` counts only while nothing new comes in (#3010): each
 * change of what `progress` answers starts it over. So a slow load is waited out
 * and a stalled one is still given up on. Counted in beats, not by the clock: a
 * page frozen by its own work (a shader compiling) had no chance to hear of any.
 */
export function settleWhileMoving(
	promise: Promise<unknown>,
	ms: number,
	progress: () => unknown
): Promise<boolean> {
	return new Promise((resolve) => {
		const beatMs = Math.min(BEAT_MS, ms);
		let seen = progress();
		let still = 0;
		const beat = setInterval(() => {
			const now = progress();
			still = now === seen ? still + beatMs : 0;
			seen = now;
			if (still >= ms) end(false);
		}, beatMs);
		const end = (inTime: boolean) => {
			clearInterval(beat);
			resolve(inTime);
		};
		promise.then(
			() => end(true),
			() => end(true)
		);
	});
}

/**
 * Raises `flag` (the backdrop's by default) on `target` once every load in `loads` has settled; null and
 * undefined entries (a look that is off) count as settled. Returns at once in
 * effect: the promise it gives back is only for tests to await.
 */
export async function announceSettled(
	loads: readonly (Promise<unknown> | null | undefined)[],
	target: SettledTarget = globalThis as SettledTarget,
	flag: typeof BACKDROP_SETTLED | typeof BREACH_SETTLED = BACKDROP_SETTLED
): Promise<void> {
	await Promise.allSettled(loads.filter((load) => load != null));
	target[flag] = true;
}
