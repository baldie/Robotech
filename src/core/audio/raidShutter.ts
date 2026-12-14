/**
 * A raid shutter slamming shut (#834, David's C on #850): his own
 * `airlock_close`, a pressure rush, a heavy clang and a hiss dying away,
 * played at the hole each time its emergency shutter (core/waves/raid
 * `shutterWanted`) starts down behind the last of a wave. Heard from the
 * cutscene's eye, or the player's once it has ended, falling off with
 * distance and panned to its side like the city's other world sounds.
 * Engine-free; src/ui/filmAudio plays it (FILM_USES.shutterSlam), and
 * `?newsfx=off` silences it.
 *
 * Taste call (taste:audio): the level, the falloff and the trim are guesses,
 * not yet heard by David.
 */
import { RAID } from '../waves/raid';

/**
 * The stretch of David's 4.08 s master that ships (tools/audio/sfx-loops
 * SFX_ONESHOTS), seconds in. The clang lands 1.88 s in; the shutter takes
 * RAID.shutMs to slam, so the clip opens that long before the clang and the
 * clang sounds as the shutter hits the bottom. It ends where the hiss has died
 * away (about -56 dBFS at 3.6 s).
 */
export const AIRLOCK_TRIM = {
	from: 1.88 - RAID.shutMs / 1000,
	to: 3.6,
	fadeInS: 0.02,
	fadeOutS: 0.3
} as const;

export const SHUTTER_SLAM = {
	/**
	 * Within this (m) of the hole it is heard at full level; past it, as
	 * 1/distance. A 60 m steel shutter slamming in the hold is heard from the
	 * cutscene's first stand, about 430 m down the hold, at more than half.
	 */
	near: 250,
	/** Further than this (m), not heard. */
	farthest: 2000,
	/** Seconds into the clip as shipped that the clang lands. */
	clangS: 1.88 - AIRLOCK_TRIM.from
} as const;

/**
 * The holes whose shutter started down between two frames: wanted open
 * before, not now. A hole only just blasted (absent before) never slams.
 */
export function shutterSlams(before: readonly boolean[], now: readonly boolean[]): number[] {
	const slams: number[] = [];
	now.forEach((open, i) => {
		if (!open && before[i] === true) slams.push(i);
	});
	return slams;
}

/** The slam's level `d` metres from the hole, 0..1 of FILM_USES.shutterSlam's. */
export function slamFalloff(d: number): number {
	if (!(d >= 0) || d >= SHUTTER_SLAM.farthest) return 0;
	return SHUTTER_SLAM.near / Math.max(d, SHUTTER_SLAM.near);
}
