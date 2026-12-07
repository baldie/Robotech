// How long the boot check waits for the launch intro to hand over to flight.
//
// The game advances at most 250 ms of simulation per frame (src/core/loop.ts),
// so on a slow software renderer the intro costs a fixed number of frames, not
// seconds: 42 frames after #125's 350 m takeoff run. A pure wall-clock limit
// failed a good build on the GitHub runner at ~0.6 fps (#130). So the check
// gives up only when both the wall time and a frame budget are spent, or when
// frames stop arriving, with a hard ceiling under the release job's timeout.
// The flight leg after it has the same shape (flightWait).

/** Long enough for any machine that draws at a usable rate. */
export const INTRO_WALL_MS = 60_000;
/** Twice the 42 frames the intro needs at the frame clamp, with room to spare. */
export const INTRO_FRAME_BUDGET = 120;
/** No new frame for this long means the page froze. */
export const INTRO_STALL_MS = 30_000;
/** Never wait past this, whatever the frames say. */
export const INTRO_CEILING_MS = 4 * 60_000;
/** Frames the flight leg must draw before it counts as flying. */
export const FLIGHT_MIN_FRAMES = 30;
/** The flight leg's own ceiling. */
export const FLIGHT_CEILING_MS = 2 * 60_000;
/** One probe of the page (an evaluate) that takes longer than this means it froze. */
export const PROBE_TIMEOUT_MS = 20_000;

export interface IntroProgress {
	/** Since the launch press. */
	elapsedMs: number;
	/** Frames drawn since the launch press. */
	frames: number;
	msSinceLastFrame: number;
}

export function introWait(p: IntroProgress): 'wait' | 'fail' {
	if (p.elapsedMs >= INTRO_CEILING_MS) return 'fail';
	if (p.msSinceLastFrame >= INTRO_STALL_MS) return 'fail';
	if (p.elapsedMs > INTRO_WALL_MS && p.frames >= INTRO_FRAME_BUDGET) return 'fail';
	return 'wait';
}

/**
 * The flight leg: fly at least `flightMs`, and on a slow renderer keep flying
 * until it has drawn FLIGHT_MIN_FRAMES, since a flat time window fails a good
 * build that draws under one frame a second.
 */
export function flightWait(p: IntroProgress, flightMs: number): 'wait' | 'done' | 'fail' {
	if (p.elapsedMs >= flightMs && p.frames >= FLIGHT_MIN_FRAMES) return 'done';
	if (p.elapsedMs >= Math.max(FLIGHT_CEILING_MS, 2 * flightMs)) return 'fail';
	if (p.msSinceLastFrame >= INTRO_STALL_MS) return 'fail';
	return 'wait';
}

/** Rejects if `promise` has not settled within `ms`: a frozen page never answers. */
export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(`${label} did not answer within ${ms / 1000}s`)), ms);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
