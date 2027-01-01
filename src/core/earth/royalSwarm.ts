/**
 * The missiles a Royal Command Battloid lets go (#3432, ./royal): they leave its pods
 * fanned out to either side, then curl in on whoever it sees. No other Invid has these.
 *
 * Each goes for where its Battloid last saw them (`aim`): while that sees them, where they
 * are, and from the moment it does not, where that was. So something solid between is the
 * way out; so is a break to the side as they come, since each stops following them over
 * the last of it (`blind`). Plain records on the sim clock, each the run's own once it is away.
 *
 * Every number is a guess (taste: pacing), not yet seen by David.
 */
import { add, dot, length, scale, sub, type Vec3 } from '../math';

export const SWARM = {
	/** How many, Corg's and Sera's (./royal `Hue.missiles`). */
	count: 10,
	/** m/s off the rail, and flat out; and how fast it gets there (m/s²). */
	leaves: 16,
	top: 34,
	accel: 40,
	/** It flies as it left this long (ms), then turns this many radians a second. */
	litMs: 380,
	turn: 2.6,
	/** This near them (m), it follows them no more: it goes in where they were just then. */
	blind: 16,
	/** How far up it leaves, and the first and last of them to each side (radians): out rather than up, so that whoever they are for sees them all the way. */
	up: 0.04,
	fan: 0.8,
	/** The same for a swarm at a wall, which gets out of nobody's way: tight, so as to strike nothing beside it. */
	close: 0.12,
	/** Each goes for somewhere this near the spot (m), a ring of them. */
	ring: 0.4,
	/** What it strikes with, its middle to its edge (m). */
	radius: 0.3,
	lifeMs: 5000
} as const;

/** ...at a jet in the air (#4364): faster than it cruises, and wide in its turns, so breaking hard is the way out. Guesses. */
export const SWARM_FAST = {
	...SWARM,
	leaves: 70,
	top: 225,
	accel: 150,
	litMs: 260,
	turn: 1.15,
	blind: 38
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
	/** It has got near, and follows them no more. */
	readonly blind?: true;
	/** At a jet in the air (#4364): it goes as `SWARM_FAST` has it. */
	readonly fast?: true;
}

/** One as it leaves `from`, on the back of one facing `heading`, for `aim`. */
export function launched(
	{
		id,
		nth,
		from,
		at,
		heading,
		of = SWARM.count,
		close,
		fast
	}: {
		readonly id: string;
		readonly nth: number;
		readonly from: Vec3;
		readonly at: Vec3;
		readonly heading: number;
		/** How many there are in the swarm. */
		readonly of?: number;
		/** At a wall, and not at somebody. */
		readonly close?: true;
		/** At a jet in the air (#4364). */
		readonly fast?: true;
	},
	by: number
): SwarmMissile {
	// Fanned from its left to its right, every other one a little steeper.
	const yaw = heading + (close ? SWARM.close : SWARM.fan) * ((2 * nth) / (of - 1) - 1);
	const up = SWARM.up + (nth % 2 ? 0.2 : 0);
	const flat = Math.cos(up);
	return {
		id: `${id}:${nth}`,
		by,
		nth,
		at: from,
		before: from,
		from,
		dir: { x: Math.sin(yaw) * flat, y: Math.sin(up), z: Math.cos(yaw) * flat },
		aim: at,
		ageMs: 0,
		...(fast ? { fast } : {})
	};
}

/**
 * One step of every missile in the air. `sees` is where the one that fired it sees its
 * quarry now, or null; `lands` what it meets on its way from one spot to another.
 */
export function stepSwarm(
	swarm: readonly SwarmMissile[],
	sees: (by: number) => Vec3 | null,
	lands: (from: Vec3, to: Vec3, m: SwarmMissile) => Vec3 | null,
	stepMs: number
): { readonly swarm: readonly SwarmMissile[]; readonly landed: readonly Vec3[] } {
	const left: SwarmMissile[] = [];
	const landed: Vec3[] = [];
	const dt = stepMs / 1000;
	for (const m of swarm) {
		const t = m.fast ? SWARM_FAST : SWARM;
		const ageMs = m.ageMs + stepMs;
		const aim = m.blind ? m.aim : (sees(m.by) ?? m.aim);
		// Its own spot in the ring round them, so they do not come in as one.
		const a = m.nth * 2.4;
		const r = t.ring * Math.sqrt((m.nth % 5) / 4);
		const way = sub({ x: aim.x + Math.sin(a) * r, y: aim.y, z: aim.z + Math.cos(a) * r }, m.at);
		const far = length(way);
		const blind = m.blind || (ageMs > t.litMs && far < t.blind);
		// Near, it goes on in to where they were just then; past that, straight on.
		const past = blind && far > 1e-6 && dot(m.dir, way) < 0;
		const dir =
			past || ageMs < t.litMs || far < 1 ? m.dir : turned(m.dir, scale(way, 1 / far), t.turn * dt);
		const speed = Math.min(t.top, t.leaves + (t.accel * Math.max(0, ageMs - t.litMs / 2)) / 1000);
		const to = add(m.at, scale(dir, speed * dt));
		const at = ageMs >= t.lifeMs ? to : lands(m.at, to, m);
		if (at) landed.push(at);
		else
			left.push({
				...m,
				at: to,
				before: m.at,
				dir,
				aim,
				ageMs,
				...(blind ? { blind: true as const } : {})
			});
	}
	return { swarm: left, landed };
}

/** `dir` turned toward `to`, both units, by no more than `most` radians. */
function turned(dir: Vec3, to: Vec3, most: number): Vec3 {
	const cos = Math.min(1, Math.max(-1, dot(dir, to)));
	const off = Math.acos(cos);
	if (off <= most) return to;
	// Square to its way, on the side it has to turn to; right behind it, over the top.
	let side = sub(to, scale(dir, cos));
	if (length(side) < 1e-6) side = { x: 0, y: 1, z: 0 };
	side = scale(side, 1 / length(side));
	const next = add(scale(dir, Math.cos(most)), scale(side, Math.sin(most)));
	return scale(next, 1 / length(next));
}
