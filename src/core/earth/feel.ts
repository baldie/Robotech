/**
 * The Invid feel protoculture at work (#2898; the design is #2734): a running
 * engine from most of the way across town, a hand blaster's shot from close by.
 * A second sense beside hearing (guide/alert), and the only thing but its eyes
 * an Invid has to go on.
 *
 * What it feels is where the thing is while it runs, never who is near it: with
 * the engine off there is no pulse, so nothing is left to know but where the
 * last one was. A bang, a falling wall, a parked Cyclone and a sealed cell make
 * none, because nobody lists them here.
 *
 * Engine-free. Taste call (taste:pacing): both reaches are Scout's picks or
 * guesses, not yet seen by David.
 */
import type { Vec3 } from '../math';

export const FEEL = {
	/**
	 * A running Cyclone, m. The main street is 380 long, and the bare sand starts
	 * some 235 past its ends: most of the town feels it, and nobody in town does
	 * from far out there. (The hand blaster's own is onfoot/blaster `ping`.)
	 */
	engine: 260
} as const;

/** Protoculture at work this step: where, and how far off it is felt. */
export interface Pulse {
	readonly at: Vec3;
	readonly reach: number;
	/** It goes on and on: an engine, not a shot. */
	readonly runs?: true;
	/** A Cyclone rolling on with nobody on it (#3816): an engine like any, and they go after it, not whoever got off. */
	readonly empty?: true;
	/** Raw, out of a cracked cell (#2900): there is no rider to look for at it. */
	readonly loose?: true;
	/** One of the Invid's own plants, torn (#3227): they know where it stands, so none gives up on the way there. */
	readonly rooted?: true;
}

const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The one of `pulses` felt from `from`: what runs before what only flashed, then the nearest. Null for none in reach. */
export function feltFrom(from: Vec3, pulses: readonly Pulse[]): Pulse | null {
	let best: Pulse | null = null;
	for (const p of pulses) {
		const d = gap(p.at, from);
		if (d > p.reach) continue;
		if (!best || (p.runs === best.runs ? d < gap(best.at, from) : p.runs)) best = p;
	}
	return best;
}

/** How near `from` is to `pulse`: 0 at the end of its reach, 1 on top of it. */
export const closeness = (from: Vec3, pulse: Pulse): number =>
	Math.max(0, 1 - gap(pulse.at, from) / pulse.reach);
