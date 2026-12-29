/**
 * What the Cyclone's engine sounds like (#2904; the design is #2734): a hum
 * with a pulse in it, protoculture and not petrol, a bit too loud because being
 * heard is the point. Made in code from oscillators: no recording, and nothing
 * taken from the show or a game.
 *
 * This says what a hum is and how it follows the bike, and defines the low
 * Protoculture hum on foot while an Invid is noticing you (#3468);
 * ui/cycloneHumAudio plays both. Render only reacts: it reads the run's engine
 * and `RunStep.noticed` and decides nothing.
 *
 * Taste call (taste:audio): the engine sound is David's pick of three (#2904 B).
 * The noticed hum (#3468) is a dedicated low kin of Glass (an octave under its
 * idle, with Glass's own note woven in so a phone's speaker still hears it),
 * synthesised in code because David brought no file and no city sound is kin to
 * Glass (#3480 A). Every number on it is a guess, not yet heard by David; if he
 * brings a recording of his own, it wins.
 */
import type { CarClass, Drive } from '../drive';
import { clamp } from '../math';
export { noticing } from '../earth/noticed';

/** A value standing still, and at the bike's top speed. */
type Climb = readonly [still: number, top: number];

export interface Hum {
	/** The note, Hz. */
	readonly hz: Climb;
	/** What sounds: each one's wave, its multiple of the note, cents off it, and its level. */
	readonly partials: readonly {
		readonly wave: 'sine' | 'triangle' | 'sawtooth' | 'square';
		readonly ratio: number;
		readonly cents?: number;
		readonly level: number;
	}[];
	/** The low-pass over them, Hz, and its Q. */
	readonly cutoff: Climb;
	readonly q: number;
	/** The pulse: beats a second, the shape of one, and how much of the level it takes away (0..1). */
	readonly pulse: {
		readonly hz: Climb;
		readonly wave: 'sine' | 'triangle' | 'sawtooth';
		readonly depth: number;
	};
	/** Seconds to come up from nothing, and to die with the tank empty. */
	readonly startS: number;
	readonly dieS: number;
	/** The gain that lands it at HUM.lufs standing still and at the top (tools/audio/hum-clips measures). */
	readonly gain: Climb;
}

/**
 * Glass (David's pick, #2904 B): a wet finger round a glass. High, clean, almost
 * a voice, its pulse the notes beating on each other.
 */
export const GLASS: Hum = {
	hz: [294, 587],
	partials: [
		{ wave: 'sine', ratio: 1, cents: -5, level: 0.5 },
		{ wave: 'sine', ratio: 1, cents: 5, level: 0.5 },
		{ wave: 'sine', ratio: 1.5, cents: 3, level: 0.3 },
		{ wave: 'triangle', ratio: 0.5, level: 0.35 },
		{ wave: 'sine', ratio: 2.76, level: 0.1 },
		{ wave: 'sine', ratio: 2.76, cents: 8, level: 0.1 }
	],
	cutoff: [3000, 6000],
	q: 0.7,
	pulse: { hz: [0.8, 2.4], wave: 'triangle', depth: 0.35 },
	startS: 1.6,
	dieS: 2.8,
	gain: [0.222, 0.304]
};

export const HUM = {
	/**
	 * Where it lands at the ear, LUFS, standing still and at the top: 7 LU over
	 * a car's idle. ...and the most of the low noticed hum on foot (#3468): 5 LU
	 * under the idling engine, loud enough to feel on a phone's speaker without
	 * competing with Invid footsteps or warnings.
	 */
	lufs: { still: -20, top: -17, noticed: -25 },
	/** Flooring it, on top of the top: this much more note and pulse. */
	boost: 0.3,
	/** In the deepest sand (#3445) its speed winds it up by this much less. */
	bogged: 0.6,
	/** Nearly stopped, the note and the pulse are this share of themselves. */
	low: 0.35,
	/** Seconds it takes to go when its rider gets off. */
	stopS: 0.45,
	/** With nothing in the tank it comes this far up, in so many seconds, and falls back. */
	fail: { to: 0.4, upS: 0.25, downS: 0.5 },
	/** A cracked cell's (#2900), heard from where it lies: the engine's own level this near (m), less with distance, none past `far`. */
	loose: { near: 5, far: 140 },
	/** Seconds the noticed hum takes to come in (quick enough to rise before a glimpse spots you), and to go. */
	noticeS: { in: 0.45, out: 1.8 }
} as const;

/**
 * The low Protoculture hum on foot while an Invid is noticing you (#3468):
 * kin to Glass (an octave under its 294 Hz idle, with the same beating pairs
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

/** `?noticedhum=off` (or 0, false): `view`. No hum on foot while you are being noticed; the engine keeps its own. */
export function pickNoticedHum(search: string): boolean {
	const raw = new URLSearchParams(search).get('noticedhum')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The Cyclone's engine as the ear has it: running, dying under its rider, or off. */
export interface EngineHeard {
	readonly engine: 'on' | 'dying' | 'off';
	/** Its speed as a share of its top on the plain throttle, 0..1, and how far it is floored, 0..1. */
	readonly speed: number;
	readonly boost: number;
}

export const ENGINE_OFF: EngineHeard = { engine: 'off', speed: 0, boost: 0 };

/**
 * What is heard of the vehicle ridden; `runs` is core/drive's `engineOn` of it, and `top` its class's top speed.
 * `bog`: how deep in soft sand it is (#3445, earth/softSand), 0..1. There it labours: flooring it winds it up no more.
 */
export function engineHeard(
	d: (Pick<Drive, 'vx' | 'vz' | 'boost'> & { readonly cls: CarClass }) | null | undefined,
	runs: boolean,
	top: number,
	bog = 0
): EngineHeard {
	if (!d || d.cls !== 'cyclone') return ENGINE_OFF;
	return {
		engine: runs ? 'on' : 'dying',
		speed: clamp(Math.hypot(d.vx, d.vz) / top, 0, 1) * (1 - HUM.bogged * bog),
		boost: clamp(d.boost, 0, 1) * (1 - bog)
	};
}

/** How much of the engine's level a cracked cell (#2900) has `d` m off, 0..1. */
export function looseShare(d: number): number {
	const { near, far } = HUM.loose;
	if (d >= far) return 0;
	return (Math.min(1, near / Math.max(d, near)) * (far - d)) / (far - Math.min(d, near));
}

/** How far up the engine is, 0 (silent) to 1 (running). */
export interface Spool {
	readonly up: number;
	/** The last thing heard of it. */
	readonly was: EngineHeard['engine'];
	/** A start with nothing in the tank: still coming up, or falling back. */
	readonly failing?: 'up' | 'down';
}

export const STOPPED: Spool = { up: 0, was: 'off' };

/** A press on the starter with nothing in the tank. */
export const failStart = (s: Spool): Spool => (s.up > 0 ? s : { ...s, failing: 'up' });

/** The spool `dt` seconds on. One dying goes on dying at its own pace after its rider has got off. */
export function stepSpool(s: Spool, engine: EngineHeard['engine'], dt: number): Spool {
	if (engine === 'on') return { up: Math.min(1, s.up + dt / GLASS.startS), was: 'on' };
	const { to, upS, downS } = HUM.fail;
	if (s.failing === 'up') {
		const up = Math.min(to, s.up + (dt * to) / upS);
		return { ...s, up, failing: up < to ? 'up' : 'down' };
	}
	const was = engine === 'off' && s.was === 'dying' ? 'dying' : engine;
	const overS = s.failing ? downS / to : was === 'dying' ? GLASS.dieS : HUM.stopS;
	const up = Math.max(0, s.up - dt / overS);
	if (up === 0) return { up, was: engine };
	return s.failing ? { ...s, up } : { up, was };
}

/** What each part of the hum is set to. */
export interface HumMix {
	readonly hz: number;
	readonly cutoff: number;
	readonly pulseHz: number;
	readonly pulseDepth: number;
	readonly gain: number;
}

/** The hum at a speed, `up` far up: coming up it climbs to its note, dying it slows, sinks and falters. */
export function humMix(heard: Pick<EngineHeard, 'speed' | 'boost'>, up: number): HumMix {
	const hum = GLASS;
	const at = ([still, top]: Climb) => still + (top - still) * heard.speed;
	const red = 1 + HUM.boost * heard.boost;
	const wound = HUM.low + (1 - HUM.low) * up;
	const hz = at(hum.hz) * red * wound;
	return {
		hz,
		cutoff: at(hum.cutoff) * red * wound,
		pulseHz: at(hum.pulse.hz) * red * wound,
		pulseDepth: hum.pulse.depth + (1 - hum.pulse.depth) * (1 - up),
		gain: at(hum.gain) * Math.sqrt(up)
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
