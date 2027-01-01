/**
 * The Regis's voice (#3917): David's 71 lines, heard from the Invid she is in. Engine-free:
 * the clips' measurements, how loud each plays, how it falls off with distance, its side, and
 * how far all else dips under it (#4164). core/earth/regis says which line is spoken and when;
 * src/ui/regisAudio plays it.
 *
 * Taste call (taste:audio): the recordings are David's, played as they are; the levels, the
 * distances and the dip are guesses, not yet heard by him.
 */
import type { Vec3 } from '../math';
import { alarmVoice } from './carAlarm';
import type { Ear } from './intruder';

/** As shipped (assets/audio/sfx/regis_*, mono), by ffmpeg's ebur128: the Ogg's loudness, and the higher of the Ogg's and the M4A's true peaks. */
export const REGIS_CLIPS = {
	regis_attack_1: { lufs: -17.2, peakDb: -3.6 },
	regis_attack_2: { lufs: -17.0, peakDb: -3.2 },
	regis_attack_3: { lufs: -17.4, peakDb: -3.5 },
	regis_attack_4: { lufs: -17.8, peakDb: -3.5 },
	regis_attack_5: { lufs: -17.6, peakDb: -3.8 },
	regis_attack_6: { lufs: -17.9, peakDb: -4.7 },
	regis_attack_7: { lufs: -18.6, peakDb: -4.3 },
	regis_control_1: { lufs: -20.2, peakDb: -4.1 },
	regis_control_2: { lufs: -21.6, peakDb: -5.5 },
	regis_control_3: { lufs: -21.3, peakDb: -6.2 },
	regis_control_4: { lufs: -21.5, peakDb: -5.1 },
	regis_decoy_1: { lufs: -18.2, peakDb: -3.0 },
	regis_decoy_2: { lufs: -22.9, peakDb: -6.5 },
	regis_decoy_3: { lufs: -16.7, peakDb: -3.0 },
	regis_enforcer_1: { lufs: -15.9, peakDb: -3.5 },
	regis_enforcer_2: { lufs: -16.7, peakDb: -3.1 },
	regis_flower_1: { lufs: -17.8, peakDb: -3.3 },
	regis_flower_2: { lufs: -19.1, peakDb: -3.1 },
	regis_flower_3: { lufs: -18.7, peakDb: -3.5 },
	regis_flower_4: { lufs: -16.9, peakDb: -2.7 },
	regis_flower_5: { lufs: -24.2, peakDb: -10.2 },
	regis_green_1: { lufs: -17.7, peakDb: -2.7 },
	regis_green_2: { lufs: -20.0, peakDb: -4.0 },
	regis_idle_2: { lufs: -21.1, peakDb: -4.3 },
	regis_idle_3: { lufs: -22.3, peakDb: -6.3 },
	regis_idle_4: { lufs: -23.3, peakDb: -9.6 },
	regis_idle_5: { lufs: -25.1, peakDb: -13.0 },
	regis_idle_6: { lufs: -25.5, peakDb: -5.0 },
	regis_idle_8: { lufs: -23.9, peakDb: -8.2 },
	regis_losing_1: { lufs: -17.7, peakDb: -3.4 },
	regis_losing_2: { lufs: -18.9, peakDb: -3.9 },
	regis_losing_3: { lufs: -19.6, peakDb: -4.2 },
	regis_losing_4: { lufs: -23.0, peakDb: -9.1 },
	regis_loss_1: { lufs: -25.4, peakDb: -8.5 },
	regis_loss_2: { lufs: -23.1, peakDb: -9.4 },
	regis_loss_3: { lufs: -21.0, peakDb: -5.1 },
	regis_loss_4: { lufs: -21.6, peakDb: -5.2 },
	regis_loss_5: { lufs: -14.4, peakDb: -2.4 },
	regis_lost_1: { lufs: -17.4, peakDb: -3.7 },
	regis_lost_2: { lufs: -18.9, peakDb: -4.7 },
	regis_lost_3: { lufs: -25.3, peakDb: -9.8 },
	regis_lost_4: { lufs: -19.3, peakDb: -4.4 },
	regis_lost_5: { lufs: -23.1, peakDb: -6.1 },
	regis_pink_1: { lufs: -21.8, peakDb: -8.3 },
	regis_pink_2: { lufs: -17.2, peakDb: -3.0 },
	regis_player_1: { lufs: -22.8, peakDb: -5.4 },
	regis_player_2: { lufs: -22.5, peakDb: -6.4 },
	regis_player_3: { lufs: -22.5, peakDb: -4.2 },
	regis_player_4: { lufs: -21.2, peakDb: -2.7 },
	regis_player_5: { lufs: -21.9, peakDb: -5.2 },
	regis_scout_1: { lufs: -18.0, peakDb: -5.0 },
	regis_scout_2: { lufs: -17.6, peakDb: -2.7 },
	regis_search_1: { lufs: -20.4, peakDb: -3.9 },
	regis_search_2: { lufs: -21.1, peakDb: -5.0 },
	regis_search_3: { lufs: -20.3, peakDb: -3.8 },
	regis_search_4: { lufs: -24.0, peakDb: -6.6 },
	regis_search_5: { lufs: -21.2, peakDb: -5.2 },
	regis_search_6: { lufs: -20.3, peakDb: -4.5 },
	regis_spotted_1: { lufs: -24.7, peakDb: -8.8 },
	regis_spotted_2: { lufs: -19.8, peakDb: -3.6 },
	regis_spotted_3: { lufs: -19.3, peakDb: -3.6 },
	regis_spotted_4: { lufs: -20.2, peakDb: -4.0 },
	regis_trooper_1: { lufs: -16.9, peakDb: -4.2 },
	regis_wave_1: { lufs: -19.0, peakDb: -3.6 },
	regis_wave_2: { lufs: -17.0, peakDb: -2.8 },
	regis_wave_3: { lufs: -19.8, peakDb: -4.7 },
	regis_wave_4: { lufs: -18.4, peakDb: -3.6 },
	regis_winning_1: { lufs: -18.0, peakDb: -2.9 },
	regis_winning_2: { lufs: -25.6, peakDb: -13.1 },
	regis_winning_3: { lufs: -25.1, peakDb: -5.8 },
	regis_winning_4: { lufs: -21.7, peakDb: -6.6 }
} as const satisfies Record<string, { readonly lufs: number; readonly peakDb: number }>;
export type RegisClip = keyof typeof REGIS_CLIPS;

export const REGIS_VOICE = {
	/** Loudness (LUFS) with the ear right by the Invid: over all there is, once that has dipped (#4164). */
	lufs: -14,
	/** No line is raised past this true peak (dBFS): a quiet one with one loud word stays quieter. Most stop here. */
	peakDb: -1.5,
	/** Full within this (m), half as loud this much farther... */
	near: 12,
	halfAt: 110,
	/** ...and fading from here (m) to nothing here. She takes nobody over 60 m from a player. */
	fadeFrom: 110,
	far: 170,
	/** Fades (s): into a line, one cut short, and one paused and taken up again. */
	fadeInS: 0.005,
	cutS: 0.04,
	/** How fast its level and side follow the Invid and the ear (s). */
	followS: 0.05,
	/**
	 * All other sound while she speaks (#4164): the level it goes down to, how long it takes
	 * down and back up (s), and how long it stays down after a line for another at once. The
	 * music eases at its own pace (ui/music `duck`).
	 */
	duck: { level: 0.25, downS: 0.15, upS: 0.8, holdS: 0.5 },
	/** Fainter than this (0 to 1, `regisFalloff`) she is too far off to hush anything for. */
	faint: 0.1
} as const;

/** The gain that lands `clip` at `REGIS_VOICE.lufs`, as near as its peak allows. */
export function regisGain(clip: RegisClip): number {
	const { lufs, peakDb } = REGIS_CLIPS[clip];
	return 10 ** (Math.min(REGIS_VOICE.lufs - lufs, REGIS_VOICE.peakDb - peakDb) / 20);
}

/** 0 to 1: her level `d` metres off. */
export function regisFalloff(d: number): number {
	const { near, halfAt, fadeFrom, far } = REGIS_VOICE;
	if (!(d >= 0) || d >= far) return 0;
	const law = d <= near ? 1 : halfAt / (halfAt + d - near);
	const k = Math.max(0, (d - fadeFrom) / (far - fadeFrom));
	return law * (1 - k * k * (3 - 2 * k));
}

/** Her voice from `at`, at `ear`: its level (0 to 1) and side (-1 to 1). */
export function regisHeard(at: Vec3, ear: Ear | null): { level: number; pan: number } {
	if (!ear) return { level: 0, pan: 0 };
	const d = Math.hypot(at.x - ear.eye.x, at.y - ear.eye.y, at.z - ear.eye.z);
	return {
		level: regisFalloff(d),
		pan: alarmVoice(at, ear).pan * Math.min(1, d / REGIS_VOICE.near)
	};
}
