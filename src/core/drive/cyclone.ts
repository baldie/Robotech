/**
 * The Cyclone (#2894, the VR-052; the design is #2734 and #2746): the Earth
 * town's one vehicle, ridden with the same hands as a car is driven. It is one
 * more class of the driving (drive/drive), so getting on and off, standing
 * where it was left and hitting things are the cars' own code; what is its own
 * is here: its size, its handling and where its rider sits.
 *
 * David: "When you're off the bike, you're walking. And when you're on the
 * bike, it's on. So there's no in between."
 *
 * Engine-free. The speed is canon's (200 km/h, Canon.md); every other number
 * is Scout's or the builder's guess (taste:pacing), to change by riding it.
 */
import { ARMOUR } from './armour';
import { SADDLE } from './saddleGun';
import type { CarHandling, MovedCar, ParkedCar } from './drive';

/** Its size as a stand-in (m), a real one's: half its width and length, and its height. */
export const CYCLONE_SIZE = { hw: 0.25, hd: 1.2, h: 1.2 } as const;

/** Flat out, floored (m/s): the VR-052's 200 km/h on the road. */
export const CYCLONE_FLAT_OUT = 200 / 3.6;

/** Its top on the plain throttle (m/s): already half again the quickest city car's. */
const TOP = 34;

/** Where its rider sits (m, in its frame): the hips over the road and ahead of its middle, and the bars from there. */
export const CYCLONE_SADDLE = {
	hips: 0.86,
	ahead: -0.32,
	bars: { up: 1.04, ahead: 0.56 }
} as const;

/** Where a canister goes in, under the lid on its tank (m, in its frame): render/city/cycloneFittings draws it. */
export const CYCLONE_FILLER = { up: 1.11, ahead: -0.2 } as const;

export const CYCLONE_HANDLING: CarHandling = {
	bike: true,
	top: TOP,
	boostTop: CYCLONE_FLAT_OUT / TOP,
	reverse: 4,
	accel: 13,
	brake: 30,
	drag: 4,
	// Round a crossroads at town speed, and a long curve flat out.
	turn: 2.8,
	turnLoss: 0.7,
	grip: 12,
	health: 3,
	// Under 0: into the turn, as a rider leans, where a car's springs throw it out.
	lean: { roll: -0.62, pitch: 0.03, rate: 7 },
	mass: 0.25,
	armour: ARMOUR,
	saddle: SADDLE
};

/** Where its place in the drivable cars is, standing at `at`, facing `heading`. */
export function cycloneAt(
	id: number,
	at: { readonly x: number; readonly y: number; readonly z: number },
	heading: number
): ParkedCar {
	return { id, cls: 'cyclone', x: at.x, y: at.y, z: at.z, heading, ...CYCLONE_SIZE };
}

/** `car` standing whole where it was put: a run's own record of it from its first step (`run.cars`). */
export function standing(car: ParkedCar): MovedCar {
	const { id, x, y, z, heading } = car;
	return { id, x, y, z, heading, health: CYCLONE_HANDLING.health, dead: false };
}
