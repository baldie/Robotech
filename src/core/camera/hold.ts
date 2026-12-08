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
/** A hold that starts close to the plane slows over this much, at least. */
const SHORTEST = 8;
/** The nearest line a late start sets with the full run-out. */
const NEAREST = 10;

/** Where the eye comes to rest and the run-out it slows over, decided once as the hold starts. */
export interface Hold {
	readonly line: number;
	readonly soft: number;
}

/**
 * The hold for a view, decided once as it starts: HOLD_OUT, or short of
 * where the eye already is, so that starting it never moves the camera. A
 * start close to the plane (a craft that crossed under its own control has its
 * eye about one boom, 32 m, out) shortens the run-out rather than move the
 * line forward under the eye: it may come to rest a few metres inside.
 */
export function holdLine(view: ChaseView, breach: Breach): Hold {
	const out = dot(sub(view.eye, breach.center), breach.normal);
	const soft = Math.min(SOFT, Math.max(SHORTEST, out - NEAREST));
	return { line: Math.min(HOLD_OUT, out - soft), soft };
}

export function holdOutside(view: ChaseView, breach: Breach, { line, soft }: Hold): ChaseView {
	const out = dot(sub(view.eye, breach.center), breach.normal);
	if (out >= line + soft) return view;
	const held = line + soft * Math.exp((out - line) / soft - 1);
	return { ...view, eye: add(view.eye, scale(breach.normal, held - out)) };
}
