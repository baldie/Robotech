// How long the boot check waits for the launch intro to hand over to flight.
//
// The game advances at most 250 ms of simulation per frame (src/core/loop.ts),
// so on a slow software renderer the intro costs a fixed number of frames, not
// seconds: 42 frames after #125's 350 m takeoff run. A pure wall-clock limit
// failed a good build on the GitHub runner at ~0.6 fps (#130). So the check
// gives up only when both the wall time and a frame budget are spent, or when
// frames stop arriving, with a hard ceiling under the release job's timeout.

/** Long enough for any machine that draws at a usable rate. */
export const INTRO_WALL_MS = 60_000;
/** Twice the 42 frames the intro needs at the frame clamp, with room to spare. */
export const INTRO_FRAME_BUDGET = 120;
/** No new frame for this long means the page froze. */
export const INTRO_STALL_MS = 30_000;
/** Never wait past this, whatever the frames say (the job times out at 15 min). */
export const INTRO_CEILING_MS = 6 * 60_000;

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
