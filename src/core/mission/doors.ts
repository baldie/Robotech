/**
 * The doors that close behind the craft (#200, with `?autopilot=on`): two
 * plates slide across the torn hole once the craft is through, the SDF-1
 * staunching its wound, and the cut to black waits for them (sequencer
 * endingVisual). render/breach draws them; this is only the timing.
 *
 * Taste call (taste:pacing): 1.5 s is the issue's figure, eased in and out so
 * heavy plates start slow and settle as they meet.
 */
import { clamp, smoothstep } from '../math';

/** From the crossing to the doors meeting. */
export const DOORS_MS = 1500;
/** The shut doors stay in view this long before the cut to black starts: half a second, so the seal reads from out in space (#343). */
export const DOORS_HOLD_MS = 500;

/** How far shut the doors are, 0 open to 1 sealed, by time since the crossing. */
export function doorsClosed(msSinceEnd: number): number {
	return smoothstep(0, 1, clamp(msSinceEnd / DOORS_MS, 0, 1));
}

/** Whether the doors met between two consecutive steps (null: the run had not ended). */
export function doorsSealed(before: number | null, after: number | null): boolean {
	return before !== null && after !== null && before < DOORS_MS && after >= DOORS_MS;
}
