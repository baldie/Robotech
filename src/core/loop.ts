/**
 * Fixed-timestep accumulator.
 *
 * Browsers hand us frames at whatever rate they feel like, and on a phone that
 * rate changes mid-run. Simulating directly against frame time makes behaviour
 * depend on the device, which is exactly the kind of thing that is invisible
 * until someone else plays it. This converts a variable frame delta into a
 * whole number of fixed steps.
 *
 * Engine-free on purpose: this is `src/core`, so it runs in plain node and
 * anything that is not the renderer can reuse it.
 */

/** Simulation rate. 60 steps per second. */
export const STEP_MS = 1000 / 60;

/**
 * Upper bound on the time absorbed in a single frame. Without it, a tab that
 * was backgrounded for a minute returns with 60,000ms of debt and locks the
 * main thread trying to catch up. Past this we drop the surplus.
 */
export const MAX_FRAME_MS = 250;

export interface Accumulator {
	/** Unsimulated time carried into the next frame. */
	readonly carry: number;
	/** Whole fixed steps to run this frame. */
	readonly steps: number;
	/** True when time was discarded because the frame exceeded MAX_FRAME_MS. */
	readonly clamped: boolean;
}

export function createAccumulator(): Accumulator {
	return { carry: 0, steps: 0, clamped: false };
}

/**
 * Advance the accumulator by one frame.
 *
 * @param previous state from the last frame
 * @param deltaMs elapsed time since the last frame, in milliseconds
 */
export function advance(previous: Accumulator, deltaMs: number): Accumulator {
	if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
		return { carry: previous.carry, steps: 0, clamped: false };
	}

	const clamped = deltaMs > MAX_FRAME_MS;
	const usable = clamped ? MAX_FRAME_MS : deltaMs;
	const total = previous.carry + usable;
	const steps = Math.floor(total / STEP_MS);

	return { carry: total - steps * STEP_MS, steps, clamped };
}

/**
 * The time a frame feeds the sim: none while the settings menu pauses the run
 * (#128) or on the frame after a suspend, the frame time otherwise.
 */
export function frameDelta(rawMs: number, state: { paused: boolean; discard: boolean }): number {
	return state.paused || state.discard ? 0 : rawMs;
}
