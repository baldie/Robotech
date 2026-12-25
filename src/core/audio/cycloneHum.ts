/**
 * What the Cyclone's engine sounds like (#2904; the design is #2734): a hum
 * with a pulse in it, protoculture and not petrol, a bit too loud because being
 * heard is the point. Three to choose from, made in code from oscillators: no
 * recording, and nothing taken from the show or a game.
 *
 * This says what a hum is and how it follows the bike; ui/cycloneHumAudio plays
 * it. Render only reacts: it reads the run (`engineHeard`, `noticing`) and
 * decides nothing.
 *
 * Taste call (taste:audio): every number is a guess, not yet heard by David.
 * If he brings a recording of his own, it wins.
 */
import { isDown } from '../combat/damage';
import type { CarClass, Drive } from '../drive';
import type { Scout } from '../earth/scout';
import { clamp } from '../math';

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
	/** A second tone shaking the note: its multiple of it, and how far it bends it, in notes. */
	readonly buzz?: { readonly ratio: number; readonly bend: Climb };
	/** Seconds to come up from nothing, and to die with the tank empty. */
	readonly startS: number;
	readonly dieS: number;
	/** The gain that lands it at HUM.lufs standing still and at the top (tools/audio/hum-clips measures). */
	readonly gain: Climb;
}

export const HUMS = {
	/** A big slow engine felt in the chest: thick, dark, one swell after another, faster as you ride. */
	throb: {
		hz: [64, 122],
		partials: [
			{ wave: 'sawtooth', ratio: 1, level: 0.5 },
			{ wave: 'sawtooth', ratio: 1, cents: 9, level: 0.2 },
			{ wave: 'sawtooth', ratio: 2, cents: 4, level: 0.4 },
			// High enough for a phone's speaker, which has nothing to say below it.
			{ wave: 'sawtooth', ratio: 4, cents: -3, level: 0.35 }
		],
		cutoff: [600, 1700],
		q: 1.5,
		pulse: { hz: [1.7, 5.5], wave: 'sine', depth: 0.8 },
		startS: 1,
		dieS: 2,
		gain: [0.479, 0.606]
	},
	/** A wet finger round a glass: high, clean, almost a voice, its pulse the notes beating on each other. */
	glass: {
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
	},
	/** Current in a cable about to go: a hard electric buzz chopped fast, on and off like a switch. */
	wire: {
		hz: [120, 200],
		partials: [
			{ wave: 'square', ratio: 1, level: 0.4 },
			{ wave: 'sawtooth', ratio: 3, cents: 6, level: 0.45 },
			{ wave: 'sine', ratio: 1, level: 0.1 }
		],
		cutoff: [1900, 4500],
		q: 2.5,
		pulse: { hz: [11, 27], wave: 'sawtooth', depth: 0.7 },
		buzz: { ratio: 0.71, bend: [0.5, 1.1] },
		startS: 0.3,
		dieS: 1.3,
		gain: [0.361, 0.492]
	}
} as const satisfies Record<string, Hum>;
export type HumName = keyof typeof HUMS;

export const HUM = {
	/**
	 * Where every hum lands at the ear, LUFS, standing still and at the top, so
	 * none is picked for being louder: 7 LU over a car's idle. ...and the most of
	 * the hum that says you are being noticed, on foot: just over the desert's wind.
	 */
	lufs: { still: -20, top: -17, noticed: -32 },
	/** Flooring it, on top of the top: this much more note and pulse. */
	boost: 0.3,
	/** Nearly stopped, the note and the pulse are this share of themselves. */
	low: 0.35,
	/** Seconds it takes to go when its rider gets off. */
	stopS: 0.45,
	/** With nothing in the tank it comes this far up, in so many seconds, and falls back. */
	fail: { to: 0.4, upS: 0.25, downS: 0.5 },
	/** A cracked cell's (#2900), heard from where it lies: the engine's own level this near (m), less with distance, none past `far`. */
	loose: { near: 5, far: 140 },
	/** Seconds the noticed hum takes to come in, and to go. */
	noticeS: { in: 1.2, out: 2 }
} as const;

/** `?cyclonehum=throb|glass|wire`: `view`. Null, the default, is the cars' engine (core/audio/drive). */
export function pickCycloneHum(search: string): HumName | null {
	const raw = new URLSearchParams(search).get('cyclonehum')?.trim().toLowerCase();
	return raw && Object.hasOwn(HUMS, raw) ? (raw as HumName) : null;
}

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

/** What is heard of the vehicle ridden; `runs` is core/drive's `engineOn` of it, and `top` its class's top speed. */
export function engineHeard(
	d: (Pick<Drive, 'vx' | 'vz' | 'boost'> & { readonly cls: CarClass }) | null | undefined,
	runs: boolean,
	top: number
): EngineHeard {
	if (!d || d.cls !== 'cyclone') return ENGINE_OFF;
	return {
		engine: runs ? 'on' : 'dying',
		speed: clamp(Math.hypot(d.vx, d.vz) / top, 0, 1),
		boost: clamp(d.boost, 0, 1)
	};
}

/**
 * How far you are being noticed, 0..1: the most any Invid makes of you. One has
 * you; one is looking for you; one has just caught a glimpse.
 */
export function noticing(scouts: readonly Scout[] | undefined): number {
	let most = 0;
	for (const s of scouts ?? []) {
		if (isDown(s.health)) continue;
		const { state, sees } = s.alert;
		most = Math.max(most, state === 'spotted' ? 1 : state === 'heard' ? 0.6 : sees ? 0.3 : 0);
	}
	return most;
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
export function stepSpool(
	s: Spool,
	engine: EngineHeard['engine'],
	dt: number,
	hum: Pick<Hum, 'startS' | 'dieS'>
): Spool {
	if (engine === 'on') return { up: Math.min(1, s.up + dt / hum.startS), was: 'on' };
	const { to, upS, downS } = HUM.fail;
	if (s.failing === 'up') {
		const up = Math.min(to, s.up + (dt * to) / upS);
		return { ...s, up, failing: up < to ? 'up' : 'down' };
	}
	const was = engine === 'off' && s.was === 'dying' ? 'dying' : engine;
	const overS = s.failing ? downS / to : was === 'dying' ? hum.dieS : HUM.stopS;
	const up = Math.max(0, s.up - dt / overS);
	if (up === 0) return { up, was: engine };
	return s.failing ? { ...s, up } : { up, was };
}

/** What each part of a hum is set to. */
export interface HumMix {
	readonly hz: number;
	readonly cutoff: number;
	readonly pulseHz: number;
	readonly pulseDepth: number;
	/** The buzz's tone, Hz, and how far it bends the note, Hz. */
	readonly buzzHz: number;
	readonly bendHz: number;
	readonly gain: number;
}

/** The hum at a speed, `up` far up: coming up it climbs to its note, dying it slows, sinks and falters. */
export function humMix(hum: Hum, heard: Pick<EngineHeard, 'speed' | 'boost'>, up: number): HumMix {
	const at = ([still, top]: Climb) => still + (top - still) * heard.speed;
	const red = 1 + HUM.boost * heard.boost;
	const wound = HUM.low + (1 - HUM.low) * up;
	const hz = at(hum.hz) * red * wound;
	return {
		hz,
		cutoff: at(hum.cutoff) * red * wound,
		pulseHz: at(hum.pulse.hz) * red * wound,
		pulseDepth: hum.pulse.depth + (1 - hum.pulse.depth) * (1 - up),
		buzzHz: hz * (hum.buzz?.ratio ?? 0),
		bendHz: hz * (hum.buzz ? at(hum.buzz.bend) : 0),
		gain: at(hum.gain) * Math.sqrt(up)
	};
}

/** The noticed hum's share of the idling engine's gain, at its most. */
export const NOTICED_SHARE = 10 ** ((HUM.lufs.noticed - HUM.lufs.still) / 20);
