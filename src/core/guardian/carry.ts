/**
 * Battloid carries a car as a shield and hurls it (#2356, #2313 slices 3 and
 * 4, bringing back #702). Behind the grapple's Experimental toggle
 * (`?grapple=on`, #255): its tuning rides the grapple's (`GrappleTuning.carry`).
 *
 * In Battloid on its feet, a parked car on the street in front within reach,
 * the Use reads **Lift car**. The press lifts it to chest height, crosswise in
 * front of the cockpit (`heldCar`). Both hands are on it: the gun and the
 * missiles are quiet and the walk is slower (`burdened`). Fire from the front
 * (`soaks`: a round or a shell from inside the cone ahead) lands on the car,
 * not the machine, until the car is emptied; then it burns in the hands, as an
 * emptied street car does (drive/fuse), and soaks nothing more. Use again sets
 * it down in front (`setDownAt`).
 *
 * Fire while carrying hurls it where the Battloid faces, on the grapple's
 * throw (grapple `throwFrom`, its arc and its wall stop) at the car's own
 * range. A foe it flies into is struck down and stunned (`strikeDamage`: a grunt dies, the rest
 * take a heavy share); into a building it smashes as a thrown foe
 * does (core/run `slammed`). It lands as a wreck (emptied, so its fuse lights)
 * and blows at once if it was burning already.
 *
 * State in core: the hold on `ModeState.carry`, the car itself in
 * `run.cars` (drive/drive `MovedCar`), the flight on `run.hurled`. Every
 * number is a taste guess (pacing), logged in Taste.md. Engine-free.
 */
import type { Vec3 } from '../math';
import type { Role } from '../waves/waves';
import type { Grappled, GrappleTuning } from './grapple';

export interface CarryTuning {
	/** A car's middle within this (m, level) of the Battloid's pivot. */
	readonly reach: number;
	/** And its wheels within this (m) above or below the Battloid's soles: on the street it stands on. */
	readonly rise: number;
	/** Within this many degrees of the nose: the car in front. */
	readonly facing: number;
	/** Held this far (m, level) in front of the pivot. */
	readonly hold: number;
	/** Its floor held this high (m) over the pivot: chest height. */
	readonly lift: number;
	/** The walk under it, a share of the stick (both hands full). */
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
	/** What the strike takes off a foe that is not a grunt, as a share of its full health. A grunt dies. */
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
	lift: 1,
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
}

/** A car in the air (`run.hurled`): which, and its flight (grapple's, so its arc and wall stop). */
export interface Hurled {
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

/** Typed stubs (#2356): the tests come first; the code lands in the next commit. */
const NOWHERE = { x: 0, y: 0, z: 0, heading: 0 } as const;

export function liftCar(
	_at: Vec3,
	_soles: number,
	_heading: number,
	_cars: readonly LiftCandidate[],
	_tuning: CarryTuning
): number | null {
	return null;
}

/** A wall `wall(from, to)` finds: its distance (m) from `from`, or null for clear. */
export type WallFinder = ((from: Vec3, to: Vec3) => number | null) | null;

export function heldCar(
	_at: Vec3,
	_heading: number,
	_tuning: CarryTuning,
	_wall: WallFinder = null
): { readonly x: number; readonly y: number; readonly z: number; readonly heading: number } {
	return NOWHERE;
}

export function setDownAt(
	_at: Vec3,
	_heading: number,
	_ground: number,
	_tuning: CarryTuning,
	_wall: WallFinder = null
): { readonly x: number; readonly y: number; readonly z: number; readonly heading: number } {
	return NOWHERE;
}

export function soaks(_at: Vec3, _heading: number, _from: Vec3, _tuning: CarryTuning): boolean {
	return false;
}

export function burdened<
	I extends {
		readonly pitch: number;
		readonly boost: boolean;
		readonly hop?: boolean;
		readonly ground?: { readonly turn: number; readonly strafe: number };
	}
>(intent: I, _tuning: CarryTuning): I {
	return intent;
}

export function hurl(
	car: number,
	from: Vec3,
	_heading: number,
	_grapple: GrappleTuning,
	_tuning: CarryTuning,
	_wall: WallFinder,
	_ground: number = from.y
): Hurled {
	return { car, flight: { phase: 'flying', from, to: from, ms: 0, wall: false } };
}

export function stepHurled(
	h: Hurled,
	_dtMs: number,
	_grapple: GrappleTuning,
	_tuning: CarryTuning
): { readonly hurled: Hurled | null; readonly position: Vec3; readonly landed: boolean } {
	return { hurled: h, position: h.flight.from, landed: false };
}

export function hurledDown(h: Hurled, _grapple: GrappleTuning, _tuning: CarryTuning): Vec3 {
	return h.flight.from;
}

/** A foe in a flying car's way. */
export interface Struck {
	readonly slot: number;
	readonly position: Vec3;
}

export function struckBy(
	_at: Vec3,
	_foes: readonly Struck[],
	_grapple: GrappleTuning,
	_tuning: CarryTuning
): Struck | null {
	return null;
}

export function strikeDamage(
	_role: Role,
	_max: number,
	_tuning: CarryTuning,
	_whole = _max,
	_holdable = true
): number {
	return 0;
}
