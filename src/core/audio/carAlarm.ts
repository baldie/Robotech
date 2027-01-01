/**
 * Car alarms (#430): dent a parked car in Macross City and its alarm goes off,
 * carrying down the evacuated street until it runs out or you finish the car
 * off, when it chokes. Engine-free: which alarms sound, for how long, how
 * they are heard from the camera, and which of David's two recordings each
 * car sounds. src/ui/carAlarmAudio.ts plays what this says on the engine's
 * bus, so the Sound mute and the hidden-tab suspend cover it.
 *
 * The sound is David's (his verdict D on #470): two wavs of his own. Every
 * number here is a guess, cheap to change.
 */
import { cross, dot, length, sub, type Vec3 } from '../math';
import type { BreakCause } from '../city/breakables';
import type { Ear } from './intruder';
import { seeded } from '../breach/random';

export const CAR_ALARM = {
	/** How long one sounds if nothing finishes it, ms. */
	runMs: 8000,
	/** Alarms sounding at once, at most: a rampage is a short chorus, not noise. */
	voices: { desktop: 2, lowPower: 1 },
	/**
	 * A sounding car can be finished off only once it has sounded this long (ms):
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
		// The Cyclone's in armour (#4291), the same.
		armour: 1,
		missile: 4,
		dumbfire: 22,
		// A driven car's bump never finishes a dented car (#1343): cars shove in core/drive.
		ram: 0,
		// Nor a hand blaster's shot (#2896).
		blaster: 0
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

/**
 * The share of cars fitted with an alarm (David, #1327): one crushed car in
 * four sounds, the rest crumple silent and their hazard lamps stay dark.
 */
export const CAR_ALARM_SHARE = 0.25;

/**
 * Whether car `id` has an alarm in a run on `seed` (#1327): fixed per car and
 * seed by `seeded()`, so the same car answers the same way all run and the
 * loopback stays deterministic.
 */
export function hasCarAlarm(seed: number, id: number, share: number = CAR_ALARM_SHARE): boolean {
	const mixed = (Math.imul(seed >>> 0, 0x9e3779b1) ^ Math.imul(id >>> 0, 0x85ebca6b)) >>> 0;
	return seeded(mixed)() < share;
}

/** One alarm sounding: which car, where it is, and since when (ms of the run's clock). */
export interface Sounding<K> {
	readonly key: K;
	readonly at: Vec3;
	readonly since: number;
}

/** A car's key: its prop id in the run (#2425); any name in a test. */
type CarKey = string | number;

/** The run's car alarms (#2425, `Run.street`): plain data, replaced and never written in place. */
export interface AlarmState<K extends CarKey> {
	/** The alarms sounding, oldest first. */
	readonly live: readonly Sounding<K>[];
	/** Cars that have had their say, or have none to say. */
	readonly spent: Readonly<Partial<Record<K, true>>>;
	/** Hits on their way to a sounding car. */
	readonly strikes: readonly { readonly key: K; readonly due: number }[];
	/** Finished off and not yet said (`takeChoked`). */
	readonly choked: readonly Sounding<K>[];
}

/** No alarm sounding, none spent: a new run's. */
export const QUIET: AlarmState<never> = { live: [], spent: {}, strikes: [], choked: [] };

/**
 * The rules of the run's car alarms, over its record (`state`, #2425). A car's
 * alarm goes off the first time it is dented and never again that run, whether
 * it ran out or was finished.
 */
export class CarAlarms<K extends CarKey> {
	/** The run's record these rules read and replace. */
	state: AlarmState<K> = QUIET;
	private readonly cap: number;

	/**
	 * `fitted` says which cars have an alarm at all (#1327, `hasCarAlarm`): a car
	 * without one never sounds, so its hazard lamps, read off `list()`, never flash.
	 */
	constructor(
		lowPower: boolean,
		private readonly fitted: (key: K) => boolean = () => true
	) {
		this.cap = lowPower ? CAR_ALARM.voices.lowPower : CAR_ALARM.voices.desktop;
	}

	/** How many sound now. */
	get sounding(): number {
		return this.state.live.length;
	}

	private spend(key: K): AlarmState<K> {
		return { ...this.state, spent: { ...this.state.spent, [key]: true } };
	}

	/** A car is dented at `now`: its alarm goes off, unless it has none or has had its say. */
	start(key: K, at: Vec3, now: number): boolean {
		if (this.state.spent[key]) return false;
		this.state = this.spend(key);
		if (!this.fitted(key)) return false;
		const live = [...this.state.live, { key, at, since: now }].slice(-this.cap);
		this.state = { ...this.state, live };
		return true;
	}

	/**
	 * A car blows up (#479): if its alarm is going it chokes now, armed or not,
	 * and it never goes off again this run.
	 */
	blow(key: K): void {
		const choked = this.state.live.filter((s) => s.key === key);
		this.silence(key);
		if (choked.length) this.state = { ...this.state, choked: [...this.state.choked, ...choked] };
	}

	/**
	 * A car taken off the street whole (#1129): its alarm, if going, stops
	 * without the choke, and it never goes off again this run.
	 */
	silence(key: K): void {
		const s = this.spend(key);
		this.state = {
			...s,
			live: s.live.filter((l) => l.key !== key),
			strikes: s.strikes.filter((l) => l.key !== key)
		};
	}

	/** A car is hit again at `due` (ms): if it is sounding, and armed, that finishes it. */
	strike(key: K, due: number): void {
		const s = this.state;
		if (s.live.some((l) => l.key === key))
			this.state = { ...s, strikes: [...s.strikes, { key, due }] };
	}

	/** At `now`: the hits that have landed, and the alarms that have run out. */
	frame(now: number): void {
		const s = this.state;
		if (!s.live.length && !s.strikes.length) return;
		let live = s.live;
		const choked: Sounding<K>[] = [];
		for (const { key, due } of s.strikes) {
			const hit = due <= now && live.find((l) => l.key === key);
			if (!hit || due - hit.since < CAR_ALARM.armMs) continue;
			choked.push(hit);
			live = live.filter((l) => l !== hit);
		}
		const next = live.filter((l) => now - l.since < CAR_ALARM.runMs);
		if (next.length === s.live.length && !s.strikes.length) return;
		this.state = {
			...s,
			live: next,
			strikes: s.strikes.filter((k) => k.due > now),
			choked: choked.length ? [...s.choked, ...choked] : s.choked
		};
	}

	/** The alarms sounding, oldest first. */
	list(): readonly Sounding<K>[] {
		return this.state.live;
	}

	/** The alarms finished off since the last call, once each: each one bleats. */
	takeChoked(): readonly Sounding<K>[] {
		const out = this.state.choked;
		if (out.length) this.state = { ...this.state, choked: [] };
		return out;
	}

	/** A new run: silence, and every car whole again. */
	reset(): void {
		this.state = QUIET;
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

/**
 * David's two alarms (#430, his verdict D on #470), looped by
 * tools/audio/sfx-loops (ALARM_LOOPS) and encoded CITY_HEADROOM_DB down, mono.
 * `lufs`: the loop as shipped, measured with ffmpeg's ebur128 (one channel).
 */
export const ALARM_CLIPS = {
	car_alarm_1: { lufs: -14.9 },
	car_alarm_2: { lufs: -15.3 }
} as const;
export type AlarmClip = keyof typeof ALARM_CLIPS;
export const ALARM_CLIP_NAMES = Object.keys(ALARM_CLIPS) as AlarmClip[];

/**
 * Which of the two a car sounds: fixed by where it stands, so one car always
 * sounds the same and the cars down a street do not all sound alike.
 */
export function alarmClip(at: Vec3): AlarmClip {
	const x = Math.floor(at.x);
	const z = Math.floor(at.z);
	const h = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0;
	return ALARM_CLIP_NAMES[(((h >>> 7) ^ h) >>> 0) % ALARM_CLIP_NAMES.length]!;
}

/** The gain that lands `clip` at CAR_ALARM.lufs at the car. */
export function alarmGain(clip: AlarmClip): number {
	return 10 ** ((CAR_ALARM.lufs - ALARM_CLIPS[clip].lufs) / 20);
}

/**
 * The choke when a car is finished off, made from the alarm itself: its loop
 * winds down, the pitch falling to `pitchTo` of itself and the level to
 * nothing over `seconds`, as a siren whose power is cut.
 */
export const ALARM_CHOKE = { seconds: 0.3, pitchTo: 0.35 } as const;

/**
 * Car alarms (#430): standard since David kept them (#545). `?caralarm=off`
 * is the kill switch.
 */
export function pickCarAlarm(search: string): boolean {
	const raw = new URLSearchParams(search).get('caralarm')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
