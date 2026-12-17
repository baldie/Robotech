/**
 * One button, two meanings (#315, David: E taps for Guardian, holds for
 * Battloid). A press shorter than `HOLD_MS` is a tap, fired on release; a
 * press kept down that long is a hold, fired the moment the time is up, while
 * the finger is still down (so the release after it is nothing).
 *
 * Why the tap waits for the release instead of starting Guardian on the press:
 * from Guardian a tap flies back to the fighter and a hold stands up to
 * Battloid, so a transform begun on the press would have to be undone when the
 * hold arrived. A tap is over in about a tenth of a second, which is not felt;
 * the hold has no extra wait beyond the threshold itself.
 *
 * Several sources (the key, the pad's button, the on-screen button) share one
 * press: it starts with the first and ends with the last to let go.
 * Engine-free; stepped by the device layer on the game's fixed steps.
 */
import { HOLDS } from '../hold/hold';

/** How long a press must last to be a hold, milliseconds: the shared hold's `press` (#1764). */
export const HOLD_MS = HOLDS.press;

export function createTapHold(holdMs = HOLD_MS) {
	const sources = new Set<string>();
	// Hold-only sources (#1480): the hold chip, whose early release is nothing.
	const holdOnly = new Set<string>();
	// A plain source went down in this press: only then can its release tap.
	let tappable = false;
	let heldMs = 0;
	let fired = false;
	let tap = false;
	let hold = false;
	return {
		/**
		 * A source went down. Repeats of a source already down change nothing.
		 * `holdOnly` (#1480, the hold chip): let go early, it resets, never taps.
		 */
		down(source: string, opts?: { holdOnly?: boolean }) {
			if (sources.has(source)) return;
			if (sources.size === 0) {
				heldMs = 0;
				fired = false;
				tappable = false;
			}
			sources.add(source);
			if (opts?.holdOnly) holdOnly.add(source);
			else tappable = true;
		},
		/** A source let go. The last one out ends the press: a tap if no hold fired. */
		up(source: string) {
			holdOnly.delete(source);
			if (!sources.delete(source) || sources.size > 0) return;
			if (!fired && tappable) tap = true;
			heldMs = 0;
		},
		/** Time passes while the press is down. */
		step(dtMs: number) {
			if (sources.size === 0 || fired) return;
			heldMs += dtMs;
			if (heldMs >= holdMs) {
				fired = true;
				hold = true;
			}
		},
		/** How far the press is to a hold, 0 to 1 (#1480: the hold chip's ring); 0 with none down. */
		get progress() {
			if (sources.size === 0) return 0;
			return fired ? 1 : Math.min(1, heldMs / holdMs);
		},
		/** Whether a press is down now. */
		get pressed() {
			return sources.size > 0;
		},
		/** A tap, once. */
		consumeTap(): boolean {
			const out = tap;
			tap = false;
			return out;
		},
		/** A hold, once. */
		consumeHold(): boolean {
			const out = hold;
			hold = false;
			return out;
		},
		/** Forget everything: a press left over never carries across. */
		clear() {
			sources.clear();
			holdOnly.clear();
			tappable = false;
			heldMs = 0;
			fired = false;
			tap = false;
			hold = false;
		}
	};
}

export type TapHold = ReturnType<typeof createTapHold>;
