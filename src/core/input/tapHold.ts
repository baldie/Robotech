/**
 * One button, two meanings (#315, David: E taps for Guardian, holds for
 * Battloid; #920: the Use taps and holds too). A press shorter than `HOLD_MS`
 * is a tap, told on release; a press kept down that long is a hold, told the
 * moment the time is up, while the finger is still down (so the release after
 * it is nothing).
 *
 * Why the tap waits for the release instead of starting Guardian on the press:
 * from Guardian a tap flies back to the fighter and a hold stands up to
 * Battloid, so a transform begun on the press would have to be undone when the
 * hold arrived. A tap is over in about a tenth of a second, which is not felt;
 * the hold has no extra wait beyond the threshold itself.
 *
 * Two halves (#2430; multiplayer spec section 10, phase 4a item 8):
 * - `createButton` is the device's: several sources (the key, the pad's
 *   button, the on-screen button) share one press, and all it says is whether
 *   the button is down and that it was let go. It times nothing.
 * - `PressTimers` is the run's, each player's own: `timedInput` times what the
 *   record says of the two buttons on the fixed tick and hands the step its
 *   taps and holds. A tap or hold no step has read yet waits here.
 */
import { HOLDS } from '../hold/hold';
import type { RunInput } from '../run';

/** How long a press must last to be a hold, milliseconds: the shared hold's `press` (#1764). */
export const HOLD_MS = HOLDS.press;

export function createButton() {
	const sources = new Set<string>();
	// A plain source went down in this press: only then is its end a release.
	let plain = false;
	let released = false;
	return {
		/**
		 * A source went down. Repeats of a source already down change nothing.
		 * `holdOnly` (#1480, the hold chip): let go early, it is nothing, never a tap.
		 */
		down(source: string, opts?: { holdOnly?: boolean }) {
			if (sources.has(source)) return;
			if (sources.size === 0) plain = false;
			sources.add(source);
			if (!opts?.holdOnly) plain = true;
		},
		/** A source let go. The last one out ends the press. */
		up(source: string) {
			if (!sources.delete(source) || sources.size > 0) return;
			if (plain) released = true;
		},
		/** Whether it is down now. */
		get pressed() {
			return sources.size > 0;
		},
		/** It was let go since the last call. */
		consumeUp(): boolean {
			const out = released;
			released = false;
			return out;
		},
		/** Forget everything: a press left over never carries across, and is never let go. */
		clear() {
			sources.clear();
			plain = false;
			released = false;
		}
	};
}

/** One button's press, timed. */
export interface PressTimer {
	/** Down on the last tick that timed it. */
	readonly down: boolean;
	/** How long this press has been down, ms. */
	readonly ms: number;
	/** This press has been told as a hold already. */
	readonly fired: boolean;
	/** A tap no step has read yet. */
	readonly tap: boolean;
	/** A hold no step has read yet. */
	readonly hold: boolean;
}

/** A player's two buttons that tap and hold. */
export interface PressTimers {
	/** Transform: Guardian, or Battloid. */
	readonly transform: PressTimer;
	/** The Use. */
	readonly exit: PressTimer;
}

const REST: PressTimer = { down: false, ms: 0, fired: false, tap: false, hold: false };

/**
 * One tick of `t`: the button `down` or not, `up` when it was let go since the
 * last. Down and let go between two ticks is a tap, and let go and pressed
 * again is a tap and a new press; down no more with no `up` (the device
 * cleared) is nothing. `dtMs` 0: no time passes (the deck's rails).
 */
export function stepPress(t: PressTimer, down: boolean, up: boolean, dtMs: number): PressTimer {
	let { ms, fired, hold } = t;
	const tap = t.tap || (up && !fired);
	if (up || !down) {
		ms = 0;
		fired = false;
	}
	if (down && !fired) {
		ms += dtMs;
		if (ms >= HOLD_MS) fired = hold = true;
	}
	return { down, ms, fired, tap, hold };
}

const atRest = (t: PressTimer) => !t.down && !t.tap && !t.hold;

/**
 * `input` as the step reads it: its two buttons timed into taps and holds, and
 * `left()` what is left of them once the step is done (undefined: nothing). An
 * input that names no button (a script that says its taps and holds outright)
 * is as it was. `atOnce`: under `?usekey=old` the Use is held from the press
 * and never taps.
 */
export function timedInput(
	was: PressTimers | undefined,
	input: RunInput,
	dtMs: number,
	atOnce: boolean
): { readonly input: RunInput; left(): PressTimers | undefined } {
	if (!input.transformDown && !input.exitDown) return { input, left: () => was };
	const read = (t: PressTimer | undefined, down?: () => boolean, up?: () => boolean) =>
		stepPress(t ?? REST, down?.() ?? false, up?.() ?? false, dtMs);
	let transform = read(was?.transform, input.transformDown, input.transformUp);
	let exit: PressTimer = { ...read(was?.exit, input.exitDown, input.exitUp), hold: false };
	if (atOnce) exit = { ...exit, tap: false };
	return {
		input: {
			...input,
			transform: () => {
				const pressed = input.transform?.() ?? false;
				const { tap } = transform;
				transform = { ...transform, tap: false };
				return pressed || tap;
			},
			hold: () => {
				const { hold } = transform;
				transform = { ...transform, hold: false };
				return hold;
			},
			// As read above: the device is asked once a step.
			...(input.exitDown ? { exitDown: () => exit.down } : {}),
			exitHeld: () => exit.down && (atOnce || exit.fired),
			exitTap: () => {
				const { tap } = exit;
				exit = { ...exit, tap: false };
				return tap;
			}
		},
		left: () => (atRest(transform) && atRest(exit) ? undefined : { transform, exit })
	};
}

/** How far a press is to a hold, 0 to 1 (#1480, #1842: the chips' rings); 0 with none down. */
export function pressFill(t: PressTimer | undefined, atOnce = false): number {
	if (!t?.down) return 0;
	return atOnce || t.fired ? 1 : Math.min(1, t.ms / HOLD_MS);
}
