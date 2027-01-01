/**
 * Space ambience (#228): a distant battle bed under everything, so space is
 * not deadly quiet, and the whoosh, which once played on every bank and now
 * plays, quieter, on a fly-by past a building (#1382: David, "remove the
 * whoosh when turning / rolling ... use that whoosh sound for when flying
 * fast past a building, but lower the volume on it"). Engine-free;
 * src/ui/engineAudio.ts plays what this says, through the engine's master
 * bus, so the one mute and the hidden-tab suspend cover both.
 *
 * The sounds are David's picks (#228), both Freesound, both CC0 (CREDITS.md):
 * "Whoosh Fast Pass-By" by Qvantor and "Multiple Explosions/Fireworks Noisy"
 * by Rudmer_Rotteveel.
 *
 * Taste call (taste:audio): every number below is a guess, cheap to change.
 * `?whoosh=off` and `?ambience=off` silence each; `?whoosh=<dB>` and
 * `?ambience=<dB>` trim it.
 */
import { pickLevel } from './engine';

/*
 * Levels, against the engine: the jet sits near -24 LUFS at the default half
 * throttle and the music at -14.8 (core/audio/engine).
 *
 * The whoosh master measures -16.4 LUFS over its 1.3 s, peaking at -2.1 dBFS.
 * At 0.3 (-10.5 dB), the full-rate bank's level until #1382, it landed near
 * -27 LUFS, a few dB under the half-throttle jet.
 */
/** The bank's whoosh until #1382, kept as the reference the fly-by is set under. */
export const WHOOSH_GAIN = 0.3;
/**
 * The fly-by's whoosh (#1382): half the old bank's, -6 dB, so near -33 LUFS,
 * well under the jet it rides over: the building going by, not a blast.
 */
export const FLYBY_GAIN = WHOOSH_GAIN / 2;
/**
 * The battle loop is compressed when it is encoded (tools/audio/sfx-loops),
 * and folded to mono: -37.3 LUFS, its loudest second -30.5 and its peak -5.6 dBFS. At
 * 0.7 (-3.1 dB) it averages about -41 LUFS, some 17 dB under the
 * half-throttle jet, and its loudest thump stays about 10 dB under it, and
 * further under the afterburner: always there, never competing.
 */
export const AMBIENCE_GAIN = 0.7;
/** The battle is far off: its crackle is filtered away, leaving thumps and rumble. */
export const AMBIENCE_LOWPASS_HZ = 1800;
/** Seconds the battle takes to fade in after the launch press: it is found, not switched on. */
export const AMBIENCE_FADE_IN_S = 4;
/** Seconds the battle fades out under a wave ending (#4395). */
export const AMBIENCE_FADE_OUT_S = 0.5;

/**
 * The fly-by whoosh (#1382, core/flight/flyby): the fighter fast past a
 * building's side. Played whole, at its own rate, once per pass.
 */
export interface Whoosh {
	readonly gain: number;
	readonly rate: number;
}

/** The fly-by: FLYBY_GAIN at the clip's own rate, before the `?whoosh=` trim. */
export const FLYBY_WHOOSH: Whoosh = { gain: FLYBY_GAIN, rate: 1 };

/**
 * `view`: reads `whoosh=off` (null) or `whoosh=<dB>` (a trim); anything else
 * is unity. Since #1382 it silences or trims the fly-by and the missile
 * launch's whoosh, never a bank's; the fly-by is still decided in core.
 */
export function pickWhooshLevel(search: string): number | null {
	return pickLevel(search, 'whoosh');
}

/** Reads `ambience=off` (null) or `ambience=<dB>` (a trim); anything else is unity. */
export function pickAmbienceLevel(search: string): number | null {
	return pickLevel(search, 'ambience');
}
