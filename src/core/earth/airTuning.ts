/**
 * How the Invid fly and fight up in the air (#4364): the numbers ./airHunt goes by, and the
 * sums the rest of them share with it: ./soldier, ./enforcer and ./royal, who each have a
 * jet to deal with too, and ./trooperStep and ./royalStep, whose shots may meet one.
 *
 * Taste call (taste:pacing): every number is Scout's pick or a guess, not yet seen by David.
 */
import type { AlertTuning } from '../guide/alert';
import { clamp, type Vec3 } from '../math';
import { ALPHA_FLIGHT } from './alphaFlight';
import type { Wings } from './royalFly';

/** How one of them flies up here. */
export interface Flies extends Wings {
	/** m/s, flat out. */
	readonly speed: number;
	/** Radians a second it turns to face something. */
	readonly turn: number;
	/** The middle of it, over its feet (m). */
	readonly middle: number;
}

export const AIR = {
	/** Their eyes up here: how far a jet in the sky is seen (m), how far round (degrees), all round inside this (m), and how often they look (ms). */
	eyes: { far: 900, cone: 100, near: 60, lookMs: 100, lostMs: 700 },
	/** Not seeing it, they feel where its engine is this often (ms). */
	feelsMs: 4000,
	/** They leave the ground one after another: this long after the last (ms), so many in a row. */
	rises: { eachMs: 260, row: 7 },
	/** The ball of thrust swells this long first (ms). */
	swellMs: 700,
	scout: { speed: 95, accel: 58, climb: 48, sink: 48, clear: 2.5, turn: 3.4, middle: 1.25 },
	trooper: { speed: 84, accel: 42, climb: 38, sink: 38, clear: 3, turn: 2.4, middle: 3.2 },
	/** Round where it last was, those that do not see it go at this (m), and this many radians a second. */
	rounds: { wide: 42, turn: 0.7 },
	/** Two of them keep their middles this far apart (m), giving way no faster than this (m/s). */
	apart: { least: 13, give: 16 },
	/** A cloud, not a line: each makes for its own place round the jet, this share of the way off and no more than this (m). */
	cloud: { share: 0.24, most: 60 },
	/**
	 * A Scout's claw up here: from its middle to the jet's, this far (m). It goes up this long
	 * (ms) before it would get there, and is called off after `holdMs`. After a pass, or one
	 * called off, it swings out `wide` (m) before it comes in again.
	 */
	claw: { reach: 6.5, earlyMs: 650, holdMs: 2600, passMs: 2400, wide: 75 },
	/** A Shock Trooper keeps this far from it (m), and fires at where it will be from inside `reach`, faced this nearly (radians). */
	gun: { off: 115, reach: 250, arc: 0.45, restMs: 1900, offMs: 900 },
	/** They reckon no further ahead than this (ms), nor a bend for longer than this. */
	leadMs: 2200,
	bendMs: 1100,
	/** Coming down: m/s along, then the last of it from this high (m) by ./scoutFly; no nearer whoever they see there than this (m). */
	down: { speed: 70, from: 5, room: 12, ring: 9 },
	/** What the jet takes of it, in pilots (./alphaFlight `hull`): a disc, and a missile. A claw is as on foot. */
	harm: { disc: 0.16, missile: 0.25 },
	/** Its body, to what meets it: this far round its middle on the level, and up (m). */
	body: { wide: 3.6, tall: 1.9 },
	/** With somebody on the ground too, one in this many stays down for them. */
	stays: 3,
	/** Its engine is felt from here (m). */
	felt: ALPHA_FLIGHT.felt
} as const;

const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** `eyes` on a jet in the sky (#4364): in the open up there it is seen from much further. */
export const skyward = (eyes: AlertTuning): AlertTuning => ({
	...eyes,
	sight: { ...eyes.sight, machine: AIR.eyes.far }
});
/** How something goes, as one that sees it has it: m/s, and how that changes (m/s²). */
export interface Course {
	readonly v: Vec3;
	readonly bends?: Vec3;
}

/**
 * Where something at `at` on `course` will be when what leaves `from` at `speed` (m/s) gets
 * there, if it goes on as it does: straight, or round the same bend. One that does
 * something else meanwhile is not there.
 */
export function ahead(from: Vec3, at: Vec3, course: Course | undefined, speed: number): Vec3 {
	if (!course) return at;
	const { v, bends } = course;
	const on = (s: number): Vec3 => {
		// A bend, reckoned on for longer than this, would be a spiral.
		const b = bends ? (Math.min(s, AIR.bendMs / 1000) * s) / 2 : 0;
		return {
			x: at.x + v.x * s + (bends?.x ?? 0) * b,
			y: at.y + v.y * s + (bends?.y ?? 0) * b,
			z: at.z + v.z * s + (bends?.z ?? 0) * b
		};
	};
	const most = AIR.leadMs / 1000;
	let s = 0;
	for (let k = 0; k < 5; k++) s = Math.min(most, gap(from, on(s)) / speed);
	return on(s);
}

/** Whether what goes from `a` to `b`, so big round, meets the jet at `at`. */
export function meetsJet(a: Vec3, b: Vec3, at: Vec3, radius: number): boolean {
	const { wide, tall } = AIR.body;
	// Its body squashed to a ball: as far over it counts for more.
	const up = (wide + radius) / (tall + radius);
	const from = { x: a.x - at.x, y: (a.y - at.y) * up, z: a.z - at.z };
	const way = { x: b.x - a.x, y: (b.y - a.y) * up, z: b.z - a.z };
	const long = way.x ** 2 + way.y ** 2 + way.z ** 2;
	const k =
		long > 1e-9 ? clamp(-(from.x * way.x + from.y * way.y + from.z * way.z) / long, 0, 1) : 0;
	return Math.hypot(from.x + way.x * k, from.y + way.y * k, from.z + way.z * k) <= wide + radius;
}
