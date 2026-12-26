/**
 * The Cyclone's saddle gun (#3270): one press, one bolt, straight ahead, to blow
 * apart what lies across the way and ride through where it stood.
 *
 * David: "You can shoot from the saddle to destroy debris in front of you but
 * that's about it". So it is no weapon. An Invid it lands on loses nothing, and
 * only learns where the bolt came from. Fighting is the armour's (./armour).
 *
 * It is the EP-40, which fires from the motorcycle with a limited arc (Canon.md),
 * on the hand blaster's own press (`shoot`), with the hand blaster's heat and
 * overheat lock on a meter of its own. It takes nothing from the tank, and its
 * shot is no ping: the Invid feel the engine as it is, and nothing more.
 *
 * It bears on the barricade nearest ahead inside its arc, so whoever rides at one
 * has only to press. What it clears is a barricade (../earth/debris) or a crate,
 * by the street's own rules (`RunStep.blaster`, city/street), so in a shared world
 * it is cleared for everybody.
 *
 * Here is the gun; ./saddleStep is its part of `stepRun`.
 *
 * Engine-free, on the run's fixed steps. Every number is Scout's pick or the
 * builder's guess (taste:pacing), to change by riding it.
 */
import { BLASTER, type BlasterTuning } from '../onfoot/blaster';
import type { Loose } from './armour';

export const SADDLE = {
	/** As the hand blaster heats, waits and locks; its bolt is quicker, so that riding flat out never catches it up. */
	gun: { ...BLASTER, speed: 260, damage: 0, ping: 0 } as Loose<BlasterTuning>,
	/** Where it leaves the Cyclone (m): over the road, and ahead of its middle. */
	muzzle: { up: 0.8, ahead: 1.25 },
	/** How far either side of the nose it bears (radians): about 9 degrees. */
	arc: 0.16
} as const;

export type SaddleTuning = typeof SADDLE;
