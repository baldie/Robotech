/**
 * The barrage's siren (#1618): how loud and from which side, from where the
 * beacon was planted. Heard full anywhere in the red ring, fading out past
 * it, so every player near the zone hears it. Engine-free; ui/barrageSiren
 * plays it. The clip is the SDF-1's own alarm (core/audio/film `sdf1_alarm`):
 * the ship's alarm sounding through Macross City, which lives inside it.
 * Levels are guesses (taste:audio).
 */
import type { Ear } from './intruder';
import { cross, dot, length, sub, type Vec3 } from '../math';
import type { BarrageWarnPick } from '../beacon/barrage';

export const SIREN = {
	/**
	 * Its gain at full: lands the clip (-14.1 LUFS, core/audio/film) at -22 LUFS,
	 * over the beacon's pulse (-27) and the repair (-24), under the cannons.
	 */
	level: 10 ** ((-22 - -14.1) / 20),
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
	at: Vec3,
	radius: number,
	ear: Ear | null
): { gain: number; pan: number } {
	if (!ear) return { gain: 0, pan: 0 };
	const d = sub(at, ear.eye);
	const flat = Math.hypot(d.x, d.z);
	const past = Math.max(0, flat - radius);
	const k = Math.max(0, 1 - past / SIREN.fade);
	// Right = up x forward (+X looking down +Z, +Y up), as the car alarm's (core/audio/carAlarm).
	const r = cross(ear.up, sub(ear.target, ear.eye));
	const rl = length(r);
	const dl = length(d);
	const side = dl > 1e-6 && rl > 1e-9 ? dot(r, d) / (rl * dl) : 0;
	return { gain: SIREN.level * k * k, pan: SIREN.panWidth * side };
}
