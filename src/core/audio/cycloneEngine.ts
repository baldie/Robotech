/**
 * What the Cyclone's engine sounds like (#4284): David's own five files, in
 * place of Glass (#2904, ./cycloneHum). Three loops, idle, ride and boost, are
 * blended by speed and throttle and bent a little in pitch so they read as one
 * engine; `cyclone_start` is getting on, `cyclone_rev` pulling away hard from a
 * stop. He made no file for getting off, running dry or trying an empty tank:
 * those are made from the same five.
 *
 * Engine-free: this says what each file is set to, and ui/cycloneEngineAudio
 * plays it. Render only reacts: it reads the run's drive and the step's `rev`
 * and decides nothing, so what the Invid hear is untouched.
 *
 * Taste call (taste:audio): the files, and the moments of the start and the
 * rev, are David's; every number is a guess, not yet heard by him.
 */
import { inArmour } from '../drive/armour';
import { CYCLONE_FLAT_OUT, CYCLONE_HANDLING } from '../drive/cyclone';
import type { CarClass, Drive, DriveEvent } from '../drive/drive';
import { clamp } from '../math';
import { HUM } from './cycloneHum';

/**
 * The files as shipped (3 dB down for the loops, 4 for the rest: the masters
 * reach full scale), measured with ffmpeg's ebur128 on the Oggs as two speakers
 * play them (`dualmono` for those that ship in mono); the AACs are within 0.1.
 */
export const CYCLONE_ENGINE_CLIPS = {
	cyclone_idle: { lufs: -15.7 },
	cyclone_ride_loop: { lufs: -13.5 },
	cyclone_boost_loop: { lufs: -11.8 },
	cyclone_start: { lufs: -15.1 },
	cyclone_rev: { lufs: -11.7 }
} as const;

export type CycloneEngineClip = keyof typeof CYCLONE_ENGINE_CLIPS;
export const CYCLONE_LOOPS = ['cyclone_idle', 'cyclone_ride_loop', 'cyclone_boost_loop'] as const;
export type CycloneLoop = (typeof CYCLONE_LOOPS)[number];
export type CycloneShot = Exclude<CycloneEngineClip, CycloneLoop>;

/** `HUM.lufs` was measured on one channel, which both speakers play: this much more at the ear. */
const BOTH_SPEAKERS = 3;

export const CYCLONE_ENGINE = {
	/** Loudness on two speakers, LUFS: standing and at the top as the hum was, so what was heard over it still is. */
	lufs: {
		still: HUM.lufs.still + BOTH_SPEAKERS,
		top: HUM.lufs.top + BOTH_SPEAKERS,
		/** In armour, under its jets and footsteps. */
		armour: -30,
		start: -17,
		rev: -15
	},
	/** Its speed as a share of the plain top: idle gives way to ride over `ride`, and floored, ride to boost over `boost`. */
	ride: [0.08, 0.42],
	boost: [0.5, 1.05],
	/** The throttle pulling winds it up as this much more speed would. */
	gasLead: 0.12,
	/** Each loop's playback rate where it comes in, and where it is highest. */
	rate: {
		cyclone_idle: [1, 1.25],
		cyclone_ride_loop: [0.88, 1.08],
		cyclone_boost_loop: [0.94, 1.08]
	},
	/** Seconds what is heard follows the bike over, as a time constant. */
	followS: 0.12,
	/** Seconds of the start before the loops come in under it, and that takes; pulling away already, they hurry. */
	start: { holdS: 0.7, blendS: 0.9, hurryS: 0.3, moving: 0.06 },
	/** Already running as it is first heard, its loops just fade in. */
	inS: 0.4,
	/** Getting off: this long, the pitch falling to this share. */
	off: { s: 0.4, rate: 0.55 },
	/** Run dry: it slows to this share, faltering this many times a second and more deeply as it goes. */
	die: { s: 3, rate: 0.4, faltersHz: 2.4, depth: 0.85 },
	/** An empty tank: the start's first moment, then falling back to this rate. */
	fail: { riseS: 0.5, fallS: 0.45, rate: 0.5 },
	/** Pulling away: near a stop is under this (m/s); not again for so long (sim ms); the loops sit back this far under it (share of level). */
	rev: { nearStop: 3, throttle: 0.6, gapMs: 4000, s: 2, under: 0.5, underS: 1.2 },
	/** In the deepest sand (#3445) its speed winds it up by this much less. */
	bogged: 0.6
} as const;

/** The Cyclone's engine as the ear has it: running, dying under its rider, or off. */
export interface EngineHeard {
	readonly engine: 'on' | 'dying' | 'off';
	/** Its speed as a share of its top on the plain throttle; floored it passes 1. */
	readonly speed: number;
	/** How far it is floored, how hard it pulls, and how far it is folded into armour, each 0..1. */
	readonly boost: number;
	readonly gas: number;
	readonly armour: number;
}

export const ENGINE_OFF: EngineHeard = { engine: 'off', speed: 0, boost: 0, gas: 0, armour: 0 };

/**
 * What is heard of the vehicle ridden; `runs` is core/drive's `engineOn` of it, and `top` its class's top speed.
 * `bog`: how deep in soft sand it is (#3445, earth/softSand), 0..1. There it labours: flooring it winds it up no more.
 */
export function engineHeard(
	d:
		| (Pick<Drive, 'vx' | 'vz' | 'boost' | 'armour'> &
				Partial<Pick<Drive, 'gas'>> & { readonly cls: CarClass })
		| null
		| undefined,
	runs: boolean,
	top: number,
	bog = 0
): EngineHeard {
	if (!d || d.cls !== 'cyclone') return ENGINE_OFF;
	return {
		engine: runs ? 'on' : 'dying',
		speed: (Math.hypot(d.vx, d.vz) / top) * (1 - CYCLONE_ENGINE.bogged * bog),
		boost: clamp(d.boost, 0, 1) * (1 - bog),
		gas: clamp(d.gas ?? 0, 0, 1) * (1 - bog),
		// On its feet its wheels stand still, whatever its legs do.
		armour: d.armour?.up ? 1 : clamp(d.armour?.k ?? 0, 0, 1)
	};
}

/**
 * Whether this step is the rev's moment (David, #4284: "Yes, pulling away"): the
 * Cyclone's rider pulling away hard from a stop, or nearly one, and none for a
 * while (`lastMs`, the sim clock at the last).
 */
export function revsNow(
	event: Pick<DriveEvent, 'rev'> | undefined,
	d: Pick<Drive, 'cls' | 'vx' | 'vz' | 'gas' | 'boost' | 'armour'> | null | undefined,
	clock: number,
	lastMs: number | null
): boolean {
	const { nearStop, throttle, gapMs } = CYCLONE_ENGINE.rev;
	if (!event?.rev || !d || d.cls !== 'cyclone' || inArmour(d)) return false;
	if (lastMs !== null && clock - lastMs < gapMs) return false;
	return Math.hypot(d.vx, d.vz) < nearStop && (d.boost > 0 || d.gas >= throttle);
}

/**
 * One engine's sound over time. `unheard`: not listened to yet, so one already
 * running fades in with no start; `silent`: known to be off.
 */
export interface EngineSound {
	readonly phase: 'unheard' | 'silent' | 'starting' | 'on' | 'stopping' | 'dying' | 'failing';
	/** Seconds in this phase. */
	readonly t: number;
	/** How far the loops are in, 0..1. */
	readonly up: number;
	/** What is heard, eased. */
	readonly at: Omit<EngineHeard, 'engine'>;
	/** Seconds since the rev began. Absent: none sounding. */
	readonly revS?: number;
}

export const UNHEARD: EngineSound = { phase: 'unheard', t: 0, up: 0, at: ENGINE_OFF };
const SILENT: EngineSound = { ...UNHEARD, phase: 'silent' };

/** Whether nothing of it sounds. */
export const isSilent = (s: EngineSound): boolean => s.phase === 'silent' || s.phase === 'unheard';
/** Whether it runs. */
export const isRunning = (s: EngineSound): boolean => s.phase === 'on' || s.phase === 'starting';

/** The starter with nothing in the tank. */
export const failEngine = (s: EngineSound): EngineSound =>
	isRunning(s) ? s : { ...SILENT, phase: 'failing' };

/** Pulling away hard: the rev, while it runs. */
export const revEngine = (s: EngineSound): EngineSound => (isRunning(s) ? { ...s, revS: 0 } : s);

/** `s`, `dt` seconds on, hearing `heard`. */
export function stepEngine(s: EngineSound, heard: EngineHeard, dt: number): EngineSound {
	const { start, inS, off, die, fail, rev, followS } = CYCLONE_ENGINE;
	const t = s.t + dt;
	if (heard.engine === 'on') {
		// First heard already running, it is simply there; from silence, or run dry and filled, it starts.
		if (s.phase === 'unheard') return { phase: 'on', t: 0, up: 0, at: heard };
		if (!isRunning(s)) return { phase: 'starting', t: 0, up: 0, at: heard };
		const k = 1 - Math.exp(-dt / followS);
		const ease = (key: keyof EngineSound['at']) => s.at[key] + (heard[key] - s.at[key]) * k;
		const at = {
			speed: ease('speed'),
			boost: ease('boost'),
			gas: ease('gas'),
			armour: ease('armour')
		};
		const hurry = heard.speed > start.moving || s.revS !== undefined;
		const overS =
			s.phase === 'on' ? inS : hurry ? start.hurryS : t > start.holdS ? start.blendS : 0;
		const up = overS ? Math.min(1, s.up + dt / overS) : s.up;
		const revS = s.revS === undefined ? rev.s : s.revS + dt;
		return {
			phase: up < 1 ? s.phase : 'on',
			t,
			up,
			at,
			...(revS < rev.s ? { revS } : {})
		};
	}
	switch (s.phase) {
		case 'unheard':
		case 'silent':
			return SILENT;
		case 'failing':
			return t < fail.riseS + fail.fallS ? { ...s, t } : SILENT;
		// Dying already, it goes on dying after its rider has got off.
		case 'dying':
			return t < die.s ? { ...s, t } : SILENT;
		case 'stopping':
			return t < off.s ? { ...s, t } : SILENT;
		default: {
			const { phase, up, at } = s;
			// Cut in its start, what sounded of it was the start's: the loops take over from there.
			return {
				phase: heard.engine === 'dying' ? 'dying' : 'stopping',
				t: 0,
				up: phase === 'starting' ? Math.max(up, 0.7) : up,
				at
			};
		}
	}
}

/** What one file is set to. */
export interface ClipSet {
	readonly gain: number;
	readonly rate: number;
}
export interface EngineMix {
	readonly loops: Readonly<Record<CycloneLoop, ClipSet>>;
	/** The one-shots sounding, and how far into each (s). */
	readonly shots: Readonly<Partial<Record<CycloneShot, ClipSet & { readonly atS: number }>>>;
}

const smooth = ([from, to]: readonly [number, number], x: number) => {
	const k = clamp((x - from) / (to - from), 0, 1);
	return k * k * (3 - 2 * k);
};
const between = ([a, b]: readonly [number, number], k: number) => a + (b - a) * clamp(k, 0, 1);
/** Floored on the road, as a share of the plain top. */
const FLAT_OUT = CYCLONE_FLAT_OUT / CYCLONE_HANDLING.top;
/** The gain that plays `clip` at `lufs`. */
const gainFor = (clip: CycloneEngineClip, lufs: number) =>
	10 ** ((lufs - CYCLONE_ENGINE_CLIPS[clip].lufs) / 20);
/** The two sides of an equal-power crossfade, `k` across. */
const sides = (k: number) =>
	k <= 0 ? [1, 0] : k >= 1 ? [0, 1] : [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];

/** Each loop's share (their squares add to 1) and rate at a speed and throttle. */
export function engineBlend(
	at: EngineSound['at']
): Record<CycloneLoop, { share: number; rate: number }> {
	const { ride, boost, gasLead, rate } = CYCLONE_ENGINE;
	// Half way into armour or more, it only idles.
	const wheels = 1 - clamp(at.armour * 2, 0, 1);
	const speed = at.speed * wheels;
	const wound = speed + gasLead * at.gas * wheels;
	const [idling, riding] = sides(smooth(ride, wound)) as [number, number];
	const [plain, floored] = sides(at.boost * smooth(boost, speed)) as [number, number];
	return {
		cyclone_idle: { share: idling, rate: between(rate.cyclone_idle, wound / ride[1]) },
		cyclone_ride_loop: { share: riding * plain, rate: between(rate.cyclone_ride_loop, wound) },
		cyclone_boost_loop: {
			share: riding * floored,
			rate: between(rate.cyclone_boost_loop, (speed - boost[0]) / (FLAT_OUT - boost[0]))
		}
	};
}

/** Every file's setting now. */
export function engineMix(s: EngineSound): EngineMix {
	const { lufs, off, die, fail, rev } = CYCLONE_ENGINE;
	let level = Math.sin((s.up * Math.PI) / 2);
	let wind = 1;
	let at = s.at;
	if (isSilent(s) || s.phase === 'failing') level = 0;
	else if (s.phase === 'stopping') {
		const k = clamp(s.t / off.s, 0, 1);
		level *= 1 - k;
		wind = 1 + (off.rate - 1) * k;
	} else if (s.phase === 'dying') {
		const k = clamp(s.t / die.s, 0, 1);
		const falter = 0.5 - 0.5 * Math.cos(2 * Math.PI * die.faltersHz * s.t);
		level *= Math.sqrt(1 - k) * (1 - die.depth * k * falter);
		wind = 1 + (die.rate - 1) * k;
		// It winds down through its loops as it slows.
		at = { ...at, speed: at.speed * (1 - k), boost: at.boost * (1 - k), gas: 0 };
	}
	// The rev leads, the loops coming back up under its tail.
	if (s.revS !== undefined) level *= between([rev.under, 1], s.revS / rev.underS);
	const riding = lufs.still + (lufs.top - lufs.still) * clamp(at.speed, 0, 1);
	const target = riding + (lufs.armour - riding) * at.armour;
	const blend = engineBlend(at);
	const loop = (clip: CycloneLoop): ClipSet => ({
		gain: blend[clip].share * level * gainFor(clip, target),
		rate: blend[clip].rate * wind
	});
	const shots: { -readonly [K in CycloneShot]?: ClipSet & { atS: number } } = {};
	if (s.phase === 'starting')
		shots.cyclone_start = {
			gain: Math.cos((s.up * Math.PI) / 2) * gainFor('cyclone_start', lufs.start),
			rate: 1,
			atS: s.t
		};
	else if (s.phase === 'failing') {
		const k = clamp((s.t - fail.riseS) / fail.fallS, 0, 1);
		shots.cyclone_start = {
			gain: (1 - k) * gainFor('cyclone_start', lufs.start),
			rate: 1 + (fail.rate - 1) * k,
			atS: s.t
		};
	}
	if (s.revS !== undefined)
		shots.cyclone_rev = {
			gain: (1 - at.armour) * gainFor('cyclone_rev', lufs.rev),
			rate: 1,
			atS: s.revS
		};
	return {
		loops: {
			cyclone_idle: loop('cyclone_idle'),
			cyclone_ride_loop: loop('cyclone_ride_loop'),
			cyclone_boost_loop: loop('cyclone_boost_loop')
		},
		shots
	};
}
