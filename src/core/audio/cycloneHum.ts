/**
 * Two hums made in code from oscillators, with no recording behind them:
 *
 * - Glass (David's pick, #2904 B), once the Cyclone's engine. His own files are
 *   the engine now (#4284, ./cycloneEngine); a cracked protoculture cell
 *   (#2900) and a torn Flower of Life still hum it, from where they lie.
 * - The low Protoculture hum on foot while an Invid is noticing you (#3468), a
 *   dedicated low kin of Glass (an octave under it, with Glass's own note woven
 *   in so a phone's speaker still hears it), made in code because David brought
 *   no file and no city sound is kin to Glass (#3480 A). Every number on it is a
 *   guess, not yet heard by David; if he brings a recording of his own, it wins.
 *
 * This says what each hum is; ui/decoyHumAudio and ui/cycloneHumAudio play
 * them. Render only reacts: it reads `RunStep.noticed` and decides nothing.
 */
import { clamp } from '../math';
export { noticing } from '../earth/noticed';

/** A value at first suspicion, and at full notice. */
type Climb = readonly [low: number, high: number];

export interface Hum {
	/** The note, Hz. */
	readonly hz: number;
	/** What sounds: each one's wave, its multiple of the note, cents off it, and its level. */
	readonly partials: readonly {
		readonly wave: 'sine' | 'triangle' | 'sawtooth' | 'square';
		readonly ratio: number;
		readonly cents?: number;
		readonly level: number;
	}[];
	/** The low-pass over them, Hz, and its Q. */
	readonly cutoff: number;
	readonly q: number;
	/** The pulse: beats a second, the shape of one, and how much of the level it takes away (0..1). */
	readonly pulse: {
		readonly hz: number;
		readonly wave: 'sine' | 'triangle' | 'sawtooth';
		readonly depth: number;
	};
	/** Seconds to come up from nothing, and to die away. */
	readonly startS: number;
	readonly dieS: number;
	/** The gain that lands it at HUM.lufs.still (tools/audio/hum-clips measures). */
	readonly gain: number;
}

/**
 * Glass (David's pick, #2904 B): a wet finger round a glass. High, clean, almost
 * a voice, its pulse the notes beating on each other.
 */
export const GLASS: Hum = {
	hz: 294,
	partials: [
		{ wave: 'sine', ratio: 1, cents: -5, level: 0.5 },
		{ wave: 'sine', ratio: 1, cents: 5, level: 0.5 },
		{ wave: 'sine', ratio: 1.5, cents: 3, level: 0.3 },
		{ wave: 'triangle', ratio: 0.5, level: 0.35 },
		{ wave: 'sine', ratio: 2.76, level: 0.1 },
		{ wave: 'sine', ratio: 2.76, cents: 8, level: 0.1 }
	],
	cutoff: 3000,
	q: 0.7,
	pulse: { hz: 0.8, wave: 'triangle', depth: 0.35 },
	startS: 1.6,
	dieS: 2.8,
	gain: 0.222
};

export const HUM = {
	/**
	 * Where it lands at the ear, LUFS on one channel: Glass beside you, 7 LU over
	 * a car's idle, and the top it had as the Cyclone's engine, whose loudness
	 * David's files keep (./cycloneEngine). ...and the most of the low noticed hum
	 * on foot (#3468): 5 LU under it, loud enough to feel on a phone's speaker
	 * without competing with Invid footsteps or warnings.
	 */
	lufs: { still: -20, top: -17, noticed: -25 },
	/** Nearly gone, the note and the pulse are this share of themselves. */
	low: 0.35,
	/** A cracked cell's (#2900), heard from where it lies: its full level this near (m), less with distance, none past `far`. */
	loose: { near: 5, far: 140 },
	/** Seconds the noticed hum takes to come in (quick enough to rise before a glimpse spots you), and to go. */
	noticeS: { in: 0.45, out: 1.8 }
} as const;

/**
 * The low Protoculture hum on foot while an Invid is noticing you (#3468):
 * kin to Glass (an octave under its 294 Hz, with the same beating pairs
 * and fifth, plus a sub-octave for chest pressure and Glass's own 294 Hz note
 * at 2x so a phone's speaker still hears the low note by its overtones). Pure
 * oscillators with no noise or vocal formants, so it is never mistaken for an
 * Invid (#3433).
 */
export interface NoticedHum {
	/** The note, Hz: low at first suspicion, creeping up a whole step at full notice. */
	readonly hz: Climb;
	readonly partials: Hum['partials'];
	/** The low-pass over them, Hz, and its Q: dark at first, opening as an Invid closes in. */
	readonly cutoff: Climb;
	readonly q: number;
	/** The pulse: slow and uneasy at first, quickening and deepening as suspicion climbs. */
	readonly pulse: {
		readonly hz: Climb;
		readonly wave: 'sine' | 'triangle' | 'sawtooth';
		readonly depth: Climb;
	};
	/** Gain that lands full notice (`noticed = 1`) at `HUM.lufs.noticed` (tools/audio/hum-clips measures). */
	readonly gain: number;
	/** Gain curve exponent (< 1 lifts early glimpses so you feel it before it has you). */
	readonly curve: number;
}

export const NOTICED_HUM: NoticedHum = {
	hz: [147, 165],
	partials: [
		{ wave: 'sine', ratio: 0.5, level: 0.55 },
		{ wave: 'sine', ratio: 1, cents: -6, level: 0.5 },
		{ wave: 'sine', ratio: 1, cents: 6, level: 0.5 },
		{ wave: 'triangle', ratio: 1, level: 0.25 },
		{ wave: 'sine', ratio: 1.5, cents: 4, level: 0.35 },
		{ wave: 'sine', ratio: 2, cents: -5, level: 0.28 },
		{ wave: 'sine', ratio: 2, cents: 5, level: 0.28 }
	],
	cutoff: [380, 920],
	q: 0.8,
	pulse: { hz: [0.65, 2.1], wave: 'triangle', depth: [0.28, 0.5] },
	gain: 0.112,
	curve: 0.75
};

/** `?noticedhum=off` (or 0, false): `view`. No hum on foot while you are being noticed. */
export function pickNoticedHum(search: string): boolean {
	const raw = new URLSearchParams(search).get('noticedhum')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** How much of the hum's level a cracked cell (#2900) has `d` m off, 0..1. */
export function looseShare(d: number): number {
	const { near, far } = HUM.loose;
	if (d >= far) return 0;
	return (Math.min(1, near / Math.max(d, near)) * (far - d)) / (far - Math.min(d, near));
}

/** How far up the hum is, 0 (silent) to 1, `dt` seconds on from `up`: coming in while it `calls`, else dying away. */
export function stepSpool(up: number, calls: boolean, dt: number): number {
	return calls ? Math.min(1, up + dt / GLASS.startS) : Math.max(0, up - dt / GLASS.dieS);
}

/** What each part of the hum is set to. */
export interface HumMix {
	readonly hz: number;
	readonly cutoff: number;
	readonly pulseHz: number;
	readonly pulseDepth: number;
	readonly gain: number;
}

/** Glass, `up` far up: coming in it climbs to its note, dying it slows, sinks and falters. */
export function humMix(up: number): HumMix {
	const wound = HUM.low + (1 - HUM.low) * up;
	return {
		hz: GLASS.hz * wound,
		cutoff: GLASS.cutoff * wound,
		pulseHz: GLASS.pulse.hz * wound,
		pulseDepth: GLASS.pulse.depth + (1 - GLASS.pulse.depth) * (1 - up),
		gain: GLASS.gain * Math.sqrt(up)
	};
}

/** The noticed hum at `level` (0..1, #3468): low and dark at first suspicion, rising, opening and quickening as an Invid closes in. */
export function noticedMix(level: number): HumMix {
	const k = clamp(level, 0, 1);
	const at = ([low, high]: Climb) => low + (high - low) * k;
	return {
		hz: at(NOTICED_HUM.hz),
		cutoff: at(NOTICED_HUM.cutoff),
		pulseHz: at(NOTICED_HUM.pulse.hz),
		pulseDepth: at(NOTICED_HUM.pulse.depth),
		gain: k > 0 ? NOTICED_HUM.gain * k ** NOTICED_HUM.curve : 0
	};
}
