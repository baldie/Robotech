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

/** How long a press must last to be a hold, milliseconds. Taste call (taste:ui): a guess. */
export const HOLD_MS = 350;

export function createTapHold(holdMs = HOLD_MS) {
	const sources = new Set<string>();
	let heldMs = 0;
	let fired = false;
	let tap = false;
	let hold = false;
	return {
		/** A source went down. Repeats of a source already down change nothing. */
		down(source: string) {
			if (sources.has(source)) return;
			if (sources.size === 0) {
				heldMs = 0;
				fired = false;
			}
			sources.add(source);
		},
		/** A source let go. The last one out ends the press: a tap if no hold fired. */
		up(source: string) {
			if (!sources.delete(source) || sources.size > 0) return;
			if (!fired) tap = true;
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
			heldMs = 0;
			fired = false;
			tap = false;
			hold = false;
		}
	};
}

export type TapHold = ReturnType<typeof createTapHold>;
