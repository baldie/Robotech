/**
 * The lift's arrival chime (#867): David's `elevator_has_arrived`, played at
 * the doors whenever a building lift (core/city/lifts) opens on the pilot's
 * floor: the pilot walking up to call it, or the car stopping on the floor it
 * was sent to. Never on a floor the car only passes: its doors are held shut
 * for the whole ride, so no door opens there. Engine-free; src/ui/filmAudio
 * plays it (FILM_USES.liftChime), and `?newsfx=off` silences it.
 *
 * Taste call (taste:audio): the level and the falloff are guesses, not yet
 * heard by David.
 */
import type { ShutterDoor, ShutterSound } from '../city/shutters';
import type { Vec3 } from '../math';

/** Within this (m on plan) of the doors the chime is heard at its full level; past it, as 1/distance, like the doors' own rush (core/audio/doors DOOR_NEAR). */
export const LIFT_CHIME_NEAR = 2;

/** One chime to sound: how far the doors are on plan, and where they are, for the side it is heard on. */
export interface LiftChime {
	readonly d: number;
	readonly at: Vec3;
}

/** Where a lift's doors are: the middle of the doorway, at head height. */
export function doorMiddle(door: ShutterDoor): Vec3 {
	return {
		x: (door.a[0] + door.b[0]) / 2,
		y: (door.y0 + door.y1) / 2,
		z: (door.a[1] + door.b[1]) / 2
	};
}

/** The chimes in a frame's lift-door sounds: one for each door that started opening, none for a close. */
export function liftChimes(sounds: readonly ShutterSound[]): LiftChime[] {
	return sounds.filter((s) => s.kind === 'open').map((s) => ({ d: s.d, at: doorMiddle(s.door) }));
}

/** The chime's level `d` metres from the doors on plan, 0..1 of FILM_USES.liftChime's. */
export function chimeFalloff(d: number): number {
	return LIFT_CHIME_NEAR / Math.max(d, LIFT_CHIME_NEAR);
}
