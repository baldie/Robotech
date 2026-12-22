/**
 * The U.N. Spacy hangar's lift sound (#2419): David's `hangar_lift`, played at
 * the deck as it leaves a stop, down from the street or up from the hall
 * (core/spacy/step rideStart, the step's `spacyRide`). The ride is as long as
 * the recording's motor (core/spacy/lift LIFT.rideMs), so it stops on the
 * clunk. Engine-free; src/ui/filmAudio plays it (FILM_USES.hangarLift).
 *
 * It replaces #2228's synthesised groan (Options > Experimental > Hangar lift
 * sound) on this lift; that toggle now covers the spare's street bay alone.
 *
 * Taste call (taste:audio): the level and the falloff are guesses, not yet
 * heard by David.
 */
import type { Vec3 } from '../math';

export const HANGAR_LIFT_SOUND = {
	/**
	 * Within this (m) of the deck it is heard at its full level: riding it,
	 * the camera overhead (core/camera/liftOverhead) is well inside.
	 */
	near: 40
} as const;

/** The lift's level heard from `ear`, 0..1 of FILM_USES.hangarLift's: full within `near`, then near/distance. */
export function hangarLiftFalloff(at: Vec3, ear: Vec3 | null | undefined): number {
	if (!ear) return 1;
	const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
	if (!Number.isFinite(d)) return 0;
	return HANGAR_LIFT_SOUND.near / Math.max(d, HANGAR_LIFT_SOUND.near);
}
