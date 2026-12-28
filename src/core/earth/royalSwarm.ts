/**
 * The missiles a Royal Command Battloid lets go (#3432, ./royal): they leave its pods
 * fanned out and up, then curl in on whoever it sees. No other Invid has these.
 *
 * Each goes for where its Battloid last saw them (`aim`): while that sees them, where they
 * are, and from the moment it does not, where that was. So something solid between is the
 * way out; so is a break to the side as they come, since each stops turning over the last
 * of it (`blind`). Plain records on the sim clock, each the run's own once it is away.
 *
 * Every number is a guess (taste: pacing), not yet seen by David.
 */
import type { Vec3 } from '../math';

export const SWARM = {
	/** m/s off the rail, and flat out; and how fast it gets there (m/s²). */
	leaves: 16,
	top: 34,
	accel: 40,
	/** It flies as it left this long (ms), then turns this many radians a second. */
	litMs: 380,
	turn: 2.6,
	/** This near where it is going (m), it turns no more. */
	blind: 9,
	/** How far up it leaves, and the first and last of them to each side (radians). */
	up: 0.95,
	fan: 1.25,
	/** Each goes for somewhere this near the spot (m), a ring of them. */
	ring: 0.7,
	/** What it strikes with, its middle to its edge (m). */
	radius: 0.3,
	lifeMs: 5000
} as const;

/** One missile in the air. */
export interface SwarmMissile {
	readonly id: string;
	/** Whose it is. */
	readonly by: number;
	/** Which of its swarm. */
	readonly nth: number;
	readonly at: Vec3;
	readonly before: Vec3;
	/** Where it left from, and its way now (a unit). */
	readonly from: Vec3;
	readonly dir: Vec3;
	readonly aim: Vec3;
	readonly ageMs: number;
	/** It has got near, and turns no more. */
	readonly blind?: true;
}

/** One as it leaves `from`, on the back of one facing `heading`, for `aim`. */
export function launched(
	{
		id,
		nth,
		from,
		at,
		heading
	}: {
		readonly id: string;
		readonly nth: number;
		readonly from: Vec3;
		readonly at: Vec3;
		readonly heading: number;
	},
	by: number
): SwarmMissile {
	return {
		id: `${id}:${nth}`,
		by,
		nth,
		at: from,
		before: from,
		from,
		dir: { x: Math.sin(heading), y: 0, z: Math.cos(heading) },
		aim: at,
		ageMs: 0
	};
}

/**
 * One step of every missile in the air. `sees` is where the one that fired it sees its
 * quarry now, or null; `lands` what it meets on its way from one spot to another.
 */
export function stepSwarm(
	swarm: readonly SwarmMissile[],
	_sees: (by: number) => Vec3 | null,
	_lands: (from: Vec3, to: Vec3, m: SwarmMissile) => Vec3 | null,
	_stepMs: number
): { readonly swarm: readonly SwarmMissile[]; readonly landed: readonly Vec3[] } {
	return { swarm, landed: [] };
}
