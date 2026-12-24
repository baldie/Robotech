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

export function settleWhileMoving(
	promise: Promise<unknown>,
	ms: number,
	_progress: () => unknown
): Promise<boolean> {
	return settleWithin(promise, ms);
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
