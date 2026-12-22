/**
 * A battle pod's boosters as a body ability (#770, decision #696 A): its hop
 * and, for a pod that has one, its boost-hover. Engine-free, and nothing here
 * says when to use them: whatever drives the pod holds its thrusters, the
 * rules' roam (guide/roam) or a learned mind (core/mind/regult `move`, the
 * `jump` motor), and this says what the body does with them.
 *
 * - **A hop**: it pushes off its soles at `hop` m/s and, in the air, goes
 *   over the ground `surge` times as fast as it walked.
 * - **A boost-hover** (the Glaug): held over something low, a parked car or
 *   a low wall, its thrusters lift its soles `clear` metres over the top of
 *   it and hold them there, legs tucked, while there is something under it or
 *   just ahead, till its hover time runs out (`ms` of it, back over `refillMs` on
 *   its feet). Off it, it drops back to the street.
 *
 * The Glaug's thrust "surpasses Regult" (Canon.md), so it hops higher and
 * further, and only it hovers. Taste calls (taste:pacing): the numbers are
 * guesses, not yet seen by David.
 */

export interface Hover {
	/** Its soles held this far over the top of what it clears, metres. */
	readonly clear: number;
	/** It takes off for something low this far ahead of its body, metres. */
	readonly look: number;
	/** Only things lower than this (their top, metres) are flown over; a building is walked round. */
	readonly low: number;
	/** Its hover time: ms of it, and ms on its feet to fill it again. */
	readonly ms: number;
	readonly refillMs: number;
	/** It takes off for a hover with at least this much hover time left (0-1). */
	readonly ready: number;
	/** Its fastest rise and settle while it hovers, m/s. */
	readonly climb: number;
}

export interface Boosters {
	/** A hop's lift off its soles, m/s. */
	readonly hop: number;
	/** Its ground speed in the air, times its walking pace. */
	readonly surge: number;
	/** The fall's pull, and its fastest fall (its thrusters brake it), m/s², m/s. */
	readonly gravity: number;
	readonly fall: number;
	/** Its boost-hover, if it has one. */
	readonly hover: Hover | null;
}

/** The Regult's, as it hopped before #770 (guide/roam ROAM.legs). */
export const REGULT_BOOSTERS: Boosters = {
	hop: 26,
	surge: 1,
	gravity: 24,
	fall: 50,
	hover: null
};

/** The Glaug's (#770): more thrust than a Regult's (Canon.md), a longer hop, and a hover. */
export const GLAUG_BOOSTERS: Boosters = {
	hop: 30,
	surge: 1.5,
	gravity: 24,
	fall: 50,
	hover: { clear: 3, look: 22, low: 12, ms: 3000, refillMs: 4000, ready: 0.5, climb: 24 }
};

/** The top (metres) of anything low within `radius` of (x, z), 0 for nothing. */
export type LowAt = (x: number, z: number, radius: number) => number;

/**
 * The highest low thing on its line: from its body out to `look` metres along
 * the unit (dx, dz), within `radius` of the line, 0 for nothing.
 */
export function lowAhead(
	lowAt: LowAt,
	x: number,
	z: number,
	dx: number,
	dz: number,
	look: number,
	radius: number
): number {
	let top = 0;
	const step = Math.max(1, radius);
	for (let d = 0; d <= look + 1e-6; d += step)
		top = Math.max(top, lowAt(x + dx * d, z + dz * d, radius));
	return top;
}

/** Its soles' height and rise, and its hover time left (0-1). */
export interface Lift {
	readonly feet: number;
	readonly vy: number;
	readonly hover: number;
}

/**
 * One step of its soles in the air on its boosters. `over`: the top of what
 * it hovers over now (lowAhead), or null to let it fall. It holds its soles
 * `clear` over that while its hover time lasts; with none, or nothing under, it falls
 * as a hop does.
 */
export function airStep(was: Lift, over: number | null, b: Boosters, dt: number): Lift {
	const h = b.hover;
	if (h && over !== null && over > 0 && was.hover > 0) {
		const want = over + h.clear;
		const vy = Math.max(-h.climb, Math.min(h.climb, (want - was.feet) / 0.25));
		return {
			feet: was.feet + vy * dt,
			vy,
			hover: Math.max(0, was.hover - (dt * 1000) / h.ms)
		};
	}
	const vy = Math.max(-b.fall, was.vy - b.gravity * dt);
	return { feet: was.feet + vy * dt, vy, hover: was.hover };
}

/** Its hover time left after `dt` seconds on its feet. */
export function refill(hover: number, b: Boosters, dt: number): number {
	return b.hover ? Math.min(1, hover + (dt * 1000) / b.hover.refillMs) : hover;
}
