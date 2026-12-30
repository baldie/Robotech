/**
 * The arm blade (#3817, Experimental): gliding flat out in the Cyclone's armour (#3393), Fire
 * with an Invid close in front swings the blade on its right forearm instead of firing the
 * gun on its left. One swing kills one Scout, and it never slows down for it. Then the arm
 * needs half a second, so a bunch can still get it.
 *
 * Every number is a guess (taste:pacing), to change by playing it.
 */
import type { Vec3 } from '../math';
import type { Scout } from '../earth/scout';

export interface ArmBladeTuning {
	/** From its chest to the nearest of the Invid's body (m). */
	readonly reach: number;
	/** How far up its chest is (m). */
	readonly chest: number;
	/** It glides at least this fast (m/s) to swing. */
	readonly from: number;
	/** Ms from one swing to the next; and the gun is quiet for the first `swingMs` of them. */
	readonly gapMs: number;
	readonly swingMs: number;
	/** What a cut takes off an Invid bigger than a Scout, and what it always leaves of one. */
	readonly cut: number;
	readonly leaves: number;
}

export const ARM_BLADE: ArmBladeTuning = {
	// To a Scout's middle, 3.6 to 3.9: as far as its claw comes down (3.3, and 0.5 of slack).
	reach: 2,
	chest: 1.2,
	// Its jog: only a sprint is quicker.
	from: 10,
	gapMs: 500,
	swingMs: 200,
	// Half of what a missile does.
	cut: 3,
	leaves: 0.1
};

/** A swing under way, or the arm not ready for the next (`Armour.slash`): ms since it began. */
export interface Slash {
	readonly ms: number;
}

/** What a swing would cut, and where on it. */
export interface BladeTarget {
	readonly scout: Scout;
	readonly at: Vec3;
}

/** `?armblade=on` (Experimental): `sim`. Off, Fire is always the gun. */
export function pickArmBlade(_search: string): boolean {
	return false;
}

/** The nearest Invid the blade reaches from `feet`, in front of `yaw`, with nothing between (`open`); null for none. */
export function bladeTarget(
	_feet: Vec3,
	_yaw: number,
	_scouts: readonly Scout[],
	_t: ArmBladeTuning,
	_open: (from: Vec3, to: Vec3) => boolean
): BladeTarget | null {
	return null;
}
