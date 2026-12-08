/**
 * The chase seat held outside the breach (#200): as the autopilot flies the
 * craft in, the eye stops short of the portal plane and watches it go, so the
 * doors are seen closing from outside. The aim stays on the craft.
 *
 * Only the eye's distance out along the breach's normal changes, through a
 * soft stop: identity until `SOFT` metres short of the line, then an
 * exponential that meets it with matching slope, so the eye slows to rest
 * instead of hitting a wall.
 */
import { add, dot, scale, sub } from '../math';
import type { Breach } from '../mission/breach';
import type { ChaseView } from './chase';

/**
 * Taste call (taste:pacing): where the eye comes to rest, metres out from the
 * plane. At the chase camera's 0.83 rad field of view, 180 m frames the torn
 * hole (about 150 x 115 m) with some hull around it, so the doors are seen
 * whole as they meet.
 */
export const HOLD_OUT = 180;
/** The run-out the eye slows over, metres. */
const SOFT = 40;
/** The nearest line a late start can set. */
const NEAREST = 10;

/**
 * The line to hold, decided once as the hold starts: HOLD_OUT, or short of
 * where the eye already is, so that starting it never moves the camera.
 */
export function holdLine(view: ChaseView, breach: Breach): number {
	const out = dot(sub(view.eye, breach.center), breach.normal);
	return Math.min(HOLD_OUT, Math.max(NEAREST, out - SOFT));
}

export function holdOutside(view: ChaseView, breach: Breach, line: number): ChaseView {
	const out = dot(sub(view.eye, breach.center), breach.normal);
	if (out >= line + SOFT) return view;
	const held = line + SOFT * Math.exp((out - line) / SOFT - 1);
	return { ...view, eye: add(view.eye, scale(breach.normal, held - out)) };
}
