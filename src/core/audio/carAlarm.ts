/**
 * Car alarms (#430): dent a parked car in Macross City and its alarm goes off,
 * carrying down the evacuated street until it runs out or you finish the car
 * off, when it chokes with a strangled bleat. Engine-free: which alarms sound,
 * for how long, how they are heard from the camera, and the sound itself,
 * synthesised. src/ui/carAlarmAudio.ts plays what this says on the engine's
 * bus, so the Sound mute and the hidden-tab suspend cover it.
 *
 * Taste call (taste:audio, David's category, card filed with #430): the
 * sounds are placeholders made here, not recordings; a wav of David's can take
 * the place of `alarmCycle` without anything else changing. Every number is a
 * guess, cheap to change.
 */
import { cross, dot, length, sub, type Vec3 } from '../math';
import type { BreakCause } from '../city/breakables';
import type { Ear } from './intruder';

/** The three placeholder sounds on the card: a rising whoop, a hi-lo two-tone, a horn honking. */
export const ALARM_LOOKS = ['whoop', 'twotone', 'horn'] as const;
export type AlarmLook = (typeof ALARM_LOOKS)[number];

export const CAR_ALARM = {
	/** How long one sounds if nothing finishes it, ms. */
	runMs: 8000,
	/** Alarms sounding at once, at most: a rampage is a short chorus, not noise. */
	voices: { desktop: 2, lowPower: 1 },
	/**
	 * A sounding car can be finished off only once it has whooped this long (ms):
	 * the blow that set it off, and the next footfall of the same walk, do not count.
	 */
	armMs: 1500,
	/**
	 * How close (m, to the dented car's footprint) a hit must land to finish it:
	 * on it, not merely near. A round can do it; the burner cannot.
	 */
	finishReach: {
		slam: 2,
		scrape: 0.5,
		burner: 0,
		stomp: 1.5,
		landing: 3,
		round: 1,
		missile: 4
	} satisfies Record<BreakCause, number>,
	/** Where on the car it sounds, metres above its base. */
	height: 1,
	/**
	 * Loudness at the car, LUFS: under the car's own crumple (-22) and the glass,
	 * near the concrete's -27 (core/audio/city CITY_USES).
	 */
	lufs: -27,
	/** Metres off at which it is at half its level: wider than the crunches' 45, so it carries. */
	halfAt: 60,
	/** It fades out from here (m)... */
	fadeFrom: 450,
	/** ...to nothing here. */
	farthest: 600,
	/** How far it may pan to one side. */
	panWidth: 0.6
} as const;

/** One alarm sounding: which car, where it is, and since when (ms of the run's clock). */
export interface Sounding<K> {
	readonly key: K;
	readonly at: Vec3;
	readonly since: number;
}

/**
 * The run's car alarms, keyed by car. A car's alarm goes off the first time it
 * is dented and never again that run, whether it ran out or was finished.
 */
export class CarAlarms<K> {
	private readonly cap: number;
	private live: Sounding<K>[] = [];
	private readonly spent = new Set<K>();
	private strikes: { key: K; due: number }[] = [];
	private choked: Sounding<K>[] = [];

	constructor(lowPower: boolean) {
		this.cap = lowPower ? CAR_ALARM.voices.lowPower : CAR_ALARM.voices.desktop;
	}

	/** How many sound now. */
	get sounding(): number {
		return this.live.length;
	}

	/** A car is dented at `now`: its alarm goes off, unless it has had its say. */
	start(key: K, at: Vec3, now: number): boolean {
		if (this.spent.has(key)) return false;
		this.spent.add(key);
		while (this.live.length >= this.cap) this.live.shift();
		this.live.push({ key, at, since: now });
		return true;
	}

	/**
	 * A car blows up (#479): if its alarm is going it chokes now, armed or not,
	 * and it never goes off again this run.
	 */
	blow(key: K): void {
		this.spent.add(key);
		const i = this.live.findIndex((s) => s.key === key);
		if (i >= 0) this.choked.push(...this.live.splice(i, 1));
		this.strikes = this.strikes.filter((s) => s.key !== key);
	}

	/** A car is hit again at `due` (ms): if it is sounding, and armed, that finishes it. */
	strike(key: K, due: number): void {
		if (this.live.some((s) => s.key === key)) this.strikes.push({ key, due });
	}

	/** At `now`: the hits that have landed, and the alarms that have run out. */
	frame(now: number): void {
		if (this.strikes.length) {
			const keep: { key: K; due: number }[] = [];
			for (const s of this.strikes) {
				if (s.due > now) {
					keep.push(s);
					continue;
				}
				const i = this.live.findIndex((l) => l.key === s.key);
				if (i < 0) continue;
				if (s.due - this.live[i]!.since < CAR_ALARM.armMs) continue;
				this.choked.push(...this.live.splice(i, 1));
			}
			this.strikes = keep;
		}
		this.live = this.live.filter((s) => now - s.since < CAR_ALARM.runMs);
	}

	/** The alarms sounding, oldest first. */
	list(): readonly Sounding<K>[] {
		return this.live;
	}

	/** The alarms finished off since the last call, once each: each one bleats. */
	takeChoked(): Sounding<K>[] {
		const out = this.choked;
		this.choked = [];
		return out;
	}

	/** A new run: silence, and every car whole again. */
	reset(): void {
		this.live = [];
		this.strikes = [];
		this.choked = [];
		this.spent.clear();
	}
}

/** 0..1: the alarm's level `distance` metres off. */
export function alarmFalloff(distance: number): number {
	if (!(distance >= 0) || distance >= CAR_ALARM.farthest) return 0;
	const law = CAR_ALARM.halfAt / (CAR_ALARM.halfAt + distance);
	if (distance <= CAR_ALARM.fadeFrom) return law;
	const t = (distance - CAR_ALARM.fadeFrom) / (CAR_ALARM.farthest - CAR_ALARM.fadeFrom);
	return law * (1 - t * t * (3 - 2 * t));
}

/** An alarm at `at` as heard from the camera: its distance falloff (0..1) and pan (-1..1). */
export function alarmVoice(at: Vec3, ear: Ear | null): { gain: number; pan: number } {
	if (!ear) return { gain: 0, pan: 0 };
	const d = sub(at, ear.eye);
	const distance = length(d);
	// Right = up x forward (+X looking down +Z, +Y up), as the intruder's (core/audio/intruder).
	const r = cross(ear.up, sub(ear.target, ear.eye));
	const rl = length(r);
	const side = distance > 1e-6 && rl > 1e-9 ? dot(r, d) / (rl * distance) : 0;
	return { gain: alarmFalloff(distance), pan: CAR_ALARM.panWidth * side };
}

/** A band-limited square-ish tone at phase `p`: odd harmonics under `top` Hz. */
function buzz(p: number, f: number, top: number, harmonics: readonly number[]): number {
	let v = 0;
	for (let i = 0; i < harmonics.length; i++) {
		const k = i + 1;
		if (f * k > top) break;
		v += harmonics[i]! * Math.sin(k * p);
	}
	return v;
}
/** A piezo siren's tone: odd harmonics, 1/k. */
const SIREN = [1, 0, 1 / 3, 0, 1 / 5, 0, 1 / 7];
/** A horn's: every harmonic, falling, a little nasal. */
const HORN = [1, 0.7, 0.55, 0.4, 0.3, 0.22, 0.15, 0.1];

/** A short ramp at both ends of a span, so a span starts and stops without a click. */
function edge(t: number, span: number, ramp: number): number {
	return Math.min(1, t / ramp, (span - t) / ramp);
}

interface Shape {
	/** Seconds the cycle lasts. */
	readonly seconds: number;
	/** The pitch (Hz) and level (0..1) at `t` seconds into the cycle. */
	at(t: number): { f: number; a: number };
	readonly harmonics: readonly number[];
	/** A second note under the first, as a horn's pair (0 for none). */
	readonly second: number;
}

const SHAPES: Record<AlarmLook, Shape> = {
	// The 1980s whoop: a sweep up, 450 to 1,600 Hz in half a second, again and again.
	whoop: {
		seconds: 0.55,
		at: (t) => ({
			f: 450 * (1600 / 450) ** Math.min(1, t / 0.53),
			a: edge(t, 0.55, 0.012)
		}),
		harmonics: SIREN,
		second: 0
	},
	// Hi-lo: 1,050 Hz then 780 Hz, 0.3 s each (a whole number of cycles each, so it loops clean).
	twotone: {
		seconds: 0.6,
		at: (t) => ({ f: t < 0.3 ? 1050 : 780, a: 1 }),
		harmonics: SIREN,
		second: 0
	},
	// The car's own horn honking: a two-note pair (415 and 520 Hz), 0.35 s on, 0.25 s off.
	horn: {
		seconds: 0.6,
		at: (t) => ({ f: 415, a: t < 0.35 ? edge(t, 0.35, 0.01) : 0 }),
		harmonics: HORN,
		second: 520 / 415
	}
};

function normalise(out: Float32Array, peak: number): Float32Array {
	let most = 0;
	for (const x of out) most = Math.max(most, Math.abs(x));
	if (most > 0) for (let i = 0; i < out.length; i++) out[i] = (out[i]! / most) * peak;
	return out;
}

/** One cycle of the alarm at `rate` Hz, mono, peaking at 0.9: looped, it is the alarm. */
export function alarmCycle(look: AlarmLook, rate: number): Float32Array {
	const shape = SHAPES[look];
	const n = Math.round(shape.seconds * rate);
	const out = new Float32Array(n);
	const top = rate * 0.45;
	let p = 0;
	let q = 0;
	for (let i = 0; i < n; i++) {
		const { f, a } = shape.at(i / rate);
		let v = buzz(p, f, top, shape.harmonics);
		if (shape.second) v += buzz(q, f * shape.second, top, shape.harmonics);
		out[i] = a * v;
		p += (2 * Math.PI * f) / rate;
		q += (2 * Math.PI * f * shape.second) / rate;
	}
	return normalise(out, 0.9);
}

/** The strangled bleat when a car is finished off: a pitch dropping away and dying, 0.3 s. */
export function alarmChoke(rate: number): Float32Array {
	const seconds = 0.3;
	const n = Math.round(seconds * rate);
	const out = new Float32Array(n);
	const top = rate * 0.45;
	let p = 0;
	for (let i = 0; i < n; i++) {
		const t = i / rate;
		const u = t / seconds;
		const f = 1100 * (200 / 1100) ** u;
		// A gargle (a 28 Hz wobble) as it dies, square-law to nothing.
		const a =
			Math.min(1, t / 0.005) * (1 - u) ** 2 * (0.75 + 0.25 * Math.sin(2 * Math.PI * 28 * t));
		out[i] = a * buzz(p, f, top, SIREN);
		p += (2 * Math.PI * f) / rate;
	}
	return normalise(out, 0.9);
}

/**
 * The gain that lands a look's cycle at CAR_ALARM.lufs at the car. Loudness
 * is taken as mono LUFS without the K-weighting (-0.691 dB plus the mean
 * square), which these tones, mostly 0.4 to 1.6 kHz, sit near enough.
 */
const GAINS = new Map<AlarmLook, number>();
export function alarmGain(look: AlarmLook): number {
	let g = GAINS.get(look);
	if (g === undefined) {
		const s = alarmCycle(look, 48000);
		let sum = 0;
		for (const x of s) sum += x * x;
		const lufs = -0.691 + 10 * Math.log10(sum / s.length);
		g = 10 ** ((CAR_ALARM.lufs - lufs) / 20);
		GAINS.set(look, g);
	}
	return g;
}

/**
 * Options > Experimental > Car alarms (#430): off, or one of the card's three
 * sounds. `?caralarm=whoop|twotone|horn` is its word (`on` is the whoop).
 */
export function pickCarAlarm(search: string): AlarmLook | null {
	const raw = new URLSearchParams(search).get('caralarm')?.trim().toLowerCase();
	if (raw === 'on' || raw === '1' || raw === 'true') return 'whoop';
	return (ALARM_LOOKS as readonly string[]).includes(raw ?? '') ? (raw as AlarmLook) : null;
}
