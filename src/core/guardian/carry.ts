/**
 * Battloid carries a car as a shield and hurls it (#2356, #2313 slices 3 and
 * 4, bringing back #702). Standard with the grapple since #2476, and off with
 * its kill switch (`?grapple=off`, grapple `pickGrapple`).
 *
 * In Battloid on its feet, a parked car on the street in front within reach,
 * the Use reads **Lift car**. The press lifts it over the head, crosswise on
 * the left palm (#2843, ./carThrow `carriedCar`). The gun and the missiles
 * are quiet and the walk is slower (`burdened`). Fire from the front
 * (`soaks`: a round or a shell from inside the cone ahead) lands on the car,
 * not the machine, until the car is emptied; then it burns in the hands, as an
 * emptied street car does (drive/fuse), and soaks nothing more. Use again sets
 * it down in front (`setDownAt`).
 *
 * Fire while carrying pitches it where the Battloid faces (#2843: a windup,
 * then the release), on the grapple's throw (grapple `throwFrom`, its arc and its wall stop) at the car's own
 * range. A foe it flies into is struck down and stunned (`strikeDamage`: a grunt dies, the rest
 * take a heavy share); into a building it smashes as a thrown foe
 * does (core/run `slammed`). It lands as a wreck (emptied, so its fuse lights)
 * and blows at once if it was burning already.
 *
 * State in core: the hold on `ModeState.carry`, the car itself in
 * `run.cars` (drive/drive `MovedCar`), the flight on `run.hurled`. Every
 * number is a taste guess (pacing), logged in Taste.md. Engine-free.
 */
import { clamp, type Vec3 } from '../math';
import type { PlayerId } from '../players/id';
import type { Role } from '../waves/waves';
import { spiralCar, type CarriedCar } from './carThrow';
import {
	flightAt,
	groundAt,
	heldAt,
	throwFrom,
	type Grappled,
	type GrappleTuning
} from './grapple';

export interface CarryTuning {
	/** A car's middle within this (m, level) of the Battloid's pivot. */
	readonly reach: number;
	/** And its wheels within this (m) above or below the Battloid's soles: on the street it stands on. */
	readonly rise: number;
	/** Within this many degrees of the nose: the car in front. */
	readonly facing: number;
	/** Set down this far (m, level) in front of the pivot. */
	readonly hold: number;
	/** This high (m) over the pivot a wall in the way is looked for: chest height, for a set-down and a throw. */
	readonly chest: number;
	/** The walk under it, a share of the stick. */
	readonly walk: number;
	/** Fire from within this many degrees of the nose lands on the car. */
	readonly cover: number;
	/** What a round the car soaks takes off it, in a car's hits (drive/drive `health`). */
	readonly round: number;
	/** What a shell bursting in front takes off it. */
	readonly shell: number;
	/** The hurl: how far (m) out in the open, how long (ms) it flies, how high (m) the arc. */
	readonly range: number;
	readonly flightMs: number;
	readonly arc: number;
	/** A flying car within this (m, level; and `rise` up or down) of a foe strikes it. */
	readonly strike: number;
	/** What the strike takes off a foe that is not a grunt, as a share of its full hull (#2712, core/run `blowBase`). A grunt dies. */
	readonly blow: number;
	/**
	 * A foe too big to hold (the boss, the siege walker: no grapple `presses`,
	 * #2400) takes this share instead, and stays on its feet.
	 */
	readonly heavy: number;
}

export const defaultCarryTuning: CarryTuning = {
	reach: 12,
	rise: 4,
	facing: 50,
	hold: 6,
	chest: 1,
	walk: 0.55,
	cover: 55,
	round: 0.25,
	shell: 1,
	range: 55,
	flightMs: 1000,
	arc: 8,
	strike: 6,
	blow: 0.6,
	heavy: 0.15
};

/** The Battloid's hold on a car (`ModeState.carry`). */
export interface Carry {
	/** The car's id (drive/drive `ParkedCar.id`). */
	readonly car: number;
	/** Ms since it was lifted. */
	readonly ms: number;
	/**
	 * The trigger has been let go since the lift: the next pull hurls it. A
	 * trigger already held when the car came up never throws it on its own.
	 */
	readonly armed: boolean;
	/** Where the car stood (#2843): the lift brings it up from there. */
	readonly from?: {
		readonly x: number;
		readonly y: number;
		readonly z: number;
		readonly heading: number;
	};
	/**
	 * Ms into the pitch (#2843, ./carThrow): the trigger was pulled, and it
	 * leaves the hand at `releaseMs`. It waits at 0 while the car is coming up.
	 */
	readonly throwMs?: number;
}

/** A car in the air (`run.hurled`): which, and its flight (grapple's, so its arc and wall stop). */
export interface Hurled {
	/** Who hurled it (#2428): what it hits is theirs. */
	readonly by?: PlayerId;
	readonly car: number;
	readonly flight: Extract<Grappled, { phase: 'flying' }>;
}

/** A car the Use could lift: where it stands. */
export interface LiftCandidate {
	readonly id: number;
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

/**
 * The car in front within reach the lift takes: the nearest in the cone, or
 * null. `at` is the Battloid's pivot, `soles` the height of its feet, and
 * `heading` its facing (radians, 0 along +z, as `atan2(x, z)`).
 */
export function liftCar(
	at: Vec3,
	soles: number,
	heading: number,
	cars: readonly LiftCandidate[],
	tuning: CarryTuning
): number | null {
	let best: number | null = null;
	let bestD = Infinity;
	const cone = Math.cos((tuning.facing * Math.PI) / 180);
	const fx = Math.sin(heading);
	const fz = Math.cos(heading);
	for (const c of cars) {
		const dx = c.x - at.x;
		const dz = c.z - at.z;
		if (Math.abs(dx) > tuning.reach || Math.abs(dz) > tuning.reach) continue;
		const d = Math.hypot(dx, dz);
		if (d > tuning.reach || Math.abs(c.y - soles) > tuning.rise) continue;
		if (d > 1e-6 && (dx * fx + dz * fz) / d < cone) continue;
		if (d >= bestD) continue;
		bestD = d;
		best = c.id;
	}
	return best;
}

/** A wall `wall(from, to)` finds: its distance (m) from `from`, or null for clear. */
export type WallFinder = ((from: Vec3, to: Vec3) => number | null) | null;

/**
 * Where the car goes down when it is set down or dropped: `hold` m in front of
 * the pivot (short of a wall there, looked for at chest height), on the ground
 * `ground` (its height there), crosswise as it was held.
 */
export function setDownAt(
	at: Vec3,
	heading: number,
	ground: number,
	tuning: CarryTuning,
	wall: WallFinder = null
): { readonly x: number; readonly y: number; readonly z: number; readonly heading: number } {
	const p = heldAt(at, heading, tuning.hold, at.y + tuning.chest, wall);
	return { x: p.x, y: ground, z: p.z, heading: heading + Math.PI / 2 };
}

/** Whether fire coming from `from` meets the car held in front: within `cover` degrees of the nose. */
export function soaks(at: Vec3, heading: number, from: Vec3, tuning: CarryTuning): boolean {
	const dx = from.x - at.x;
	const dz = from.z - at.z;
	const d = Math.hypot(dx, dz);
	if (d < 1e-6) return false;
	const cos = (dx * Math.sin(heading) + dz * Math.cos(heading)) / d;
	return cos >= Math.cos((tuning.cover * Math.PI) / 180);
}

/** The stick under a car (#2356): the walk slowed to `walk`, no dash and no hop. */
export function burdened<
	I extends {
		readonly pitch: number;
		readonly boost: boolean;
		readonly hop?: boolean;
		readonly ground?: { readonly turn: number; readonly strafe: number };
	}
>(intent: I, tuning: CarryTuning): I {
	const g = intent.ground;
	return {
		...intent,
		pitch: intent.pitch * tuning.walk,
		boost: false,
		hop: false,
		...(g ? { ground: { ...g, strafe: g.strafe * tuning.walk } } : {})
	};
}

/** The grapple's throw at the car's numbers: its range, flight and arc, the grapple's wall stop. */
function hurlTuning(grapple: GrappleTuning, tuning: CarryTuning): GrappleTuning {
	return { ...grapple, range: tuning.range, flightMs: tuning.flightMs, arc: tuning.arc };
}

/**
 * The hurl (#2356): from where the car is held, `range` m along `heading`,
 * short of the first wall `wall(from, to)` finds at the height `chest`, down to
 * `ground` there. It leaves the hand over the head (#2843), but still meets
 * the face of a building no taller than that.
 */
export function hurl(
	car: number,
	from: Vec3,
	heading: number,
	grapple: GrappleTuning,
	tuning: CarryTuning,
	wall: WallFinder,
	ground: number = from.y,
	chest: number = from.y
): Hurled {
	const g = throwFrom({ ...from, y: chest }, heading, hurlTuning(grapple, tuning), wall);
	// It comes down on the street (`ground`), not at the height it left the hands.
	return { car, flight: { ...g, from, to: { ...g.to, y: ground } } };
}

/**
 * One step of a hurled car's flight: on along its arc (`position`), or down
 * (`landed`, at its end: `to`, and `wall` if a wall stopped it there).
 */
export function stepHurled(
	h: Hurled,
	dtMs: number,
	grapple: GrappleTuning,
	tuning: CarryTuning
): { readonly hurled: Hurled | null; readonly position: Vec3; readonly landed: boolean } {
	const t = hurlTuning(grapple, tuning);
	const ms = h.flight.ms + dtMs;
	if (ms >= t.flightMs) return { hurled: null, position: h.flight.to, landed: true };
	const flight = { ...h.flight, ms };
	return { hurled: { ...h, flight }, position: flightAt(flight, t), landed: false };
}

/**
 * How a car in the air is (#2886): spiralling along its flight (./carThrow
 * `spiralCar`), its way the `heading` it left the hand with, `height` (m) tall.
 */
export function hurledCar(
	h: Hurled,
	heading: number,
	height: number,
	grapple: GrappleTuning,
	tuning: CarryTuning
): CarriedCar {
	const t = hurlTuning(grapple, tuning);
	const { flight } = h;
	const { from, to, ms } = flight;
	// The arc's own slope (`flightAt`): its rise over its run, each a flight.
	const rise = to.y - from.y + 4 * t.arc * (1 - (2 * ms) / t.flightMs);
	const climb = Math.atan2(rise, Math.hypot(to.x - from.x, to.z - from.z));
	return spiralCar(flightAt(flight, t), heading, climb, ms, t.flightMs, height);
}

/** Where a hurled car comes down when a foe stops it mid-flight: on its line, off the arc. */
export function hurledDown(h: Hurled, grapple: GrappleTuning, tuning: CarryTuning): Vec3 {
	return groundAt(h.flight, hurlTuning(grapple, tuning));
}

/** A foe in a flying car's way. */
export interface Struck {
	readonly slot: number;
	readonly position: Vec3;
}

/** The first foe a flying car at `at` meets: within `strike` m level and `rise` up or down, nearest first. */
export function struckBy(
	at: Vec3,
	foes: readonly Struck[],
	grapple: GrappleTuning,
	tuning: CarryTuning
): Struck | null {
	let best: Struck | null = null;
	let bestD = Infinity;
	for (const f of foes) {
		const d = Math.hypot(f.position.x - at.x, f.position.z - at.z);
		if (d > tuning.strike || d >= bestD) continue;
		if (Math.abs(f.position.y - at.y) > grapple.rise) continue;
		best = f;
		bestD = d;
	}
	return best;
}

/**
 * What a hurled car does to a foe it strikes: a grunt's all (`whole`, its
 * shield too); one the grapple can't hold (`holdable` false) `heavy` of
 * `max`; else `blow` of `max`.
 */
export function strikeDamage(
	role: Role,
	max: number,
	tuning: CarryTuning,
	whole = max,
	holdable = true
): number {
	if (role === 'tactical') return Math.max(max, whole);
	return max * clamp(holdable ? tuning.blow : tuning.heavy, 0, 1);
}
