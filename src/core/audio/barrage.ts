/* eslint-disable @typescript-eslint/no-unused-vars -- typed stubs for the test-first commit (#1618) */
/**
 * The barrage's siren (#1618): how loud and from which side, from where the
 * beacon was planted. Heard full anywhere in the red ring, fading out past
 * it, so every player near the zone hears it. Engine-free; ui/barrageSiren
 * plays it. The clip is the SDF-1's own alarm (core/audio/film `sdf1_alarm`):
 * the ship's alarm sounding through Macross City, which lives inside it.
 * Levels are guesses (taste:audio).
 */
import type { Ear } from './intruder';
import type { Vec3 } from '../math';
import type { BarrageWarnPick } from '../beacon/barrage';

export const SIREN = {
	/** Its gain at full: over the city's sounds, under the cannons. */
	level: 0.9,
	/** Past the ring by this much (m) it is silent. */
	fade: 450,
	/** How wide it pans (0 centre, 1 hard). */
	panWidth: 0.6
} as const;

/** The clip's playback rate for each pick: `wail` slows the alarm into an air-raid wail. */
export const SIREN_RATE: Readonly<Record<Exclude<BarrageWarnPick, 'off'>, number>> = {
	alarm: 1,
	wail: 0.6
};

/** The siren heard at `ear` from a ring round `at` of `radius`: full inside, fading out past it. */
export function sirenVoice(
	_at: Vec3,
	_radius: number,
	_ear: Ear | null
): { gain: number; pan: number } {
	return { gain: 0, pan: 0 };
}
