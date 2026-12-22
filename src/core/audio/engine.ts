/**
 * Engine sound (#92): how thrust becomes the jet loop's pitch and level and the
 * afterburner layer's level. Engine-free; src/ui/engineAudio.ts plays what
 * this says. Thrust is the same 0-1 signal, eased the same way, that sizes the
 * plumes (core/exhaust/plume).
 */
import { afterburnerLevel } from '../exhaust/plume';
import { clamp } from '../math';

export interface EngineMix {
	/** playbackRate of the jet loop: pitch and tempo together, as a turbine spools. */
	readonly jetRate: number;
	readonly jetGain: number;
	readonly burnerRate: number;
	readonly burnerGain: number;
}

/*
 * Taste call (taste:audio). Levels are set against the music, which measures
 * -14.8 LUFS: the jet loop (-12.9 LUFS as recorded) sits about 10 dB under it at
 * the default half throttle and about 7 dB under at full; the afterburner loop
 * (-8.8 LUFS) adds about -19 LUFS at full boost. `?engine=<dB>` trims both.
 */
/** Jet loop gain at full thrust. */
export const JET_GAIN = 0.36;
/**
 * dB the afterburner loop is encoded under its master (tools/audio/sfx-loops.ts
 * reads this), because Vorbis overshoot took it past full scale (#117).
 * BURNER_GAIN gives it back, so what the player hears is unchanged.
 */
export const BURNER_HEADROOM_DB = 1.5;
/** Afterburner loop gain fully lit: 0.31 against the master, plus the encoding headroom. */
export const BURNER_GAIN = 0.31 * 10 ** (BURNER_HEADROOM_DB / 20);
/** Jet gain at idle, as a fraction of JET_GAIN. */
const IDLE_GAIN = 0.5;
/** Jet loop playbackRate at idle and at full thrust: about -4 to +4.5 semitones. */
const IDLE_RATE = 0.8;
const FULL_RATE = 1.3;

/** The mix at eased thrust `thrust` (0-1); `level` scales both gains. */
export function engineMix(thrust: number, level = 1): EngineMix {
	const t = clamp(thrust, 0, 1);
	const burner = afterburnerLevel(t);
	return {
		jetRate: IDLE_RATE + (FULL_RATE - IDLE_RATE) * t,
		jetGain: level * JET_GAIN * (IDLE_GAIN + (1 - IDLE_GAIN) * t),
		burnerRate: 0.92 + 0.12 * burner,
		burnerGain: level * BURNER_GAIN * burner
	};
}

/** Reads `engine=off` (no engine sound, null) or `engine=<dB>` (a trim); anything else is unity. */
export function pickEngineLevel(search: string): number | null {
	return pickLevel(search, 'engine');
}

/** Reads `<key>=off` (null) or `<key>=<dB>` (a linear trim); anything else is unity. */
export function pickLevel(search: string, key: string): number | null {
	const value = new URLSearchParams(search).get(key)?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	if (value === 'off') return null;
	const db = value ? Number(value) : NaN;
	return Number.isFinite(db) ? 10 ** (db / 20) : 1;
}
