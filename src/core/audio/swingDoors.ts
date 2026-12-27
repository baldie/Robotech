/**
 * How loud the Earth town's wooden doors are (#3366): a knock and a creak as
 * one is shoved open, a clap as its leaves meet, a knock as one hits its stop,
 * each by how fast the leaf turned. Engine-free; src/ui/swingDoorAudio makes
 * the sounds. The shutters' rush (./doors) is a machine's, and stays in the city.
 *
 * Taste call (taste:audio): every number is a guess, not yet heard by David.
 */
import type { DoorSwing } from '../earth/swingDoors';

export const SWING_SOUND = {
	/** The gain of each at its hardest: about the pilot's own footsteps, a little over. */
	gain: { push: 0.2, shut: 0.26, stop: 0.18 },
	/** The turn (radians/s) heard at its hardest. */
	full: 5,
	/** Heard whole within this (m); past it, falling off as 1/distance; not at all past `far`. */
	near: 2,
	far: 60
} as const;

/** The gain of `s` heard from `d` metres. */
export function swingGain(s: Pick<DoorSwing, 'kind' | 'speed'>, d: number): number {
	const { gain, full, near, far } = SWING_SOUND;
	if (d >= far) return 0;
	return (gain[s.kind] * Math.min(1, s.speed / full) * near) / Math.max(d, near);
}
