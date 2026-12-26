/**
 * The Cyclone in armour (#2915; the design is #2734 and #2746): one press of
 * Transform and it folds round its rider into a small Battloid, on its own
 * feet, with a gun and forearm missiles. It is how you fight the Invid, and it
 * drinks Protoculture the whole time. Another press and it is a motorcycle again.
 *
 * It is a state of the ridden Cyclone (`Drive.armour`), not a thing of its
 * own, so its tank, its rider, losing it and what the Invid feel of it are the
 * bike's. Here is what armour is: the change, the legs, the guns and the blows it
 * takes. ./armourStep has its part of `stepRun`.
 *
 * Engine-free, on the run's fixed steps, loaded with the driving. Every number
 * is Scout's pick or the builder's guess (taste:pacing), to change by playing it.
 */
import { MISSILE, type MissileState, type MissileTuning } from '../missile/missile';
import { BLASTER, type Blaster, type BlasterTuning } from '../onfoot/blaster';
import { PILOT, type PilotTuning } from '../onfoot/pilot';
import type { Drive } from './drive';

/** `T` with its numbers and switches free to change: another weapon's table. */
type Loose<T> = {
	readonly [K in keyof T]: T[K] extends number
		? number
		: T[K] extends boolean
			? boolean
			: T[K] extends readonly number[]
				? readonly number[]
				: Loose<T[K]>;
};

export const ARMOUR = {
	/** Ms from motorcycle to armour, and back. The model's own change is twice as long. */
	changeMs: 1500,
	/** It starts to stand up once it rolls no faster than this (m/s): it brakes down to it first. */
	standUnder: 8,
	/** What it burns, against riding: the tank goes this many times as fast. */
	burn: 2.5,
	/** From this far into the change (0..1) it takes the blows for its rider. */
	guards: 0.5,
	/** Ms after a blow when nothing more lands, and how hard (m/s) it is knocked back. */
	grace: 700,
	knock: 6,
	/**
	 * Its legs: the pilot's own walk (../onfoot/pilot) at its size. As tall as its
	 * model stands (2.0 m; Canon.md has 2.5, and David has settled neither).
	 */
	legs: {
		...PILOT,
		height: 2,
		headroom: 1.9,
		radius: 0.45,
		jog: 7,
		sprint: 10.5,
		turnRate: 9,
		strideLength: 1.9,
		walkStrideLength: 0.8
	} as PilotTuning,
	/** The gun on its right forearm (canon's EP-40), held down for steady fire. It heats, and locks when it is run out. */
	gun: {
		...BLASTER,
		gun: { base: 7, roundsPerTick: 8, refillDelayMs: 500, refillPerSecond: 3, locks: true },
		gapMs: 100,
		/** A Scout has 6 (../combat/damage): about four seconds of it. */
		damage: 0.14,
		range: 120,
		speed: 260,
		ping: 0,
		outMs: 900,
		muzzle: { right: 0.42, down: 0.45, ahead: 0.75 }
	} as Loose<BlasterTuning>,
	/** Its missiles: the GR-97's, two on each forearm (Canon.md). They home on the Invid nearest the middle of the view. */
	missiles: {
		...MISSILE,
		salvo: 4,
		rippleMs: 70,
		reloadMs: 5000,
		lockRange: 110,
		lockConeDeg: 14,
		holdConeDeg: 20,
		// At once: whatever is under the reticle as it is pressed.
		lockMs: 1,
		launchSpeed: 22,
		dropMs: 90,
		fan: 0.35,
		topSpeed: 75,
		accel: 160,
		turnDeg: 420,
		weave: 0.22,
		weaveNear: 25,
		// Gone before it could be a bike again, so none is ever left in the air behind it.
		lifeMs: 1450,
		fuse: 1.7,
		hardpoints: [
			{ x: -0.48, y: -0.1, z: 0.45 },
			{ x: 0.48, y: -0.1, z: 0.45 },
			{ x: -0.6, y: -0.1, z: 0.45 },
			{ x: 0.6, y: -0.1, z: 0.45 }
		]
	} as Loose<MissileTuning>,
	/** What one takes off a Scout: a whole salvo leaves it a third. */
	missileDamage: 1,
	/** Where they leave from, over its feet (m). */
	shoulder: 1.45
} as const;

export type ArmourTuning = typeof ARMOUR;

/** Slots for the missiles in the air: one salvo is gone before the next is loaded. */
export const ARMOUR_SLOTS = ARMOUR.missiles.salvo * 2;

/** What the armour of the ridden Cyclone is doing. Absent until first asked for. */
export interface Armour {
	/** 0 a motorcycle .. 1 on its feet. */
	readonly k: number;
	/** Where it is going: on its feet, or back. */
	readonly up: boolean;
	/** Ms until another blow can land. */
	readonly graceMs: number;
	/** The gun's heat, and its rounds fired. */
	readonly gun: Blaster;
	readonly missiles: MissileState;
}

/** Any of it is armour: neither a bike nor to be got off. */
export const inArmour = (d: Pick<Drive, 'armour'> | null | undefined): boolean =>
	!!d?.armour && (d.armour.k > 0 || d.armour.up);

/** On its feet, all the way: it walks and fires. */
export const standsArmoured = (d: Pick<Drive, 'armour'> | null | undefined): boolean =>
	!!d?.armour && d.armour.up && d.armour.k >= 1;
