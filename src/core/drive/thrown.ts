/**
 * Thrown off the Cyclone (#4093). David: "The invid should be able to knock you off
 * your bike with, you should be able to wipe out. Both should result in a tuck and roll".
 */

export interface ThrownTuning {
	/** A Scout's claw takes the rider off at this speed or faster (m/s); slower, it only shoves. */
	readonly claw: number;
	/** Into something solid at `from` m/s or faster, with at least `square` of that straight into it (45 degrees). */
	readonly crash: { readonly from: number; readonly square: number };
}

export const THROWN: ThrownTuning = {
	claw: 5,
	crash: { from: 15, square: Math.SQRT1_2 }
};
