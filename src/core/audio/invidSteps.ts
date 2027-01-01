/**
 * Earth's Invid footsteps (#3746, #4382):
 * - Scouts keep the Zentraedi's own step clips (core/audio/foes `ONFOOT_STEP` /
 *   `POD_STEP`), scaled by size and paced so sixteen Scouts at once stay clear
 *   and never turn into mush (#3746).
 * - Every non-Scout walking/running Invid (Soldier, Shock Trooper, Enforcer)
 *   plays David's `invid_step` sound (#4382), one sound per footfall in sync
 *   with ground contact, scaled in loudness, reach and gentle pitch by size.
 * - Flight landings (Soldier/Shock Trooper) and skyfall touchdowns (`touched`)
 *   retain their existing landing audio; airborne movement produces no footsteps;
 *   collapse/crash sounds are untouched.
 *
 * Engine-free and timed on the sim clock (`run.clock`). `src/ui/filmAudio.ts`
 * (`foes()`) plays `plays` (Scouts and flight landings) and
 * `src/ui/invidStepAudio.ts` plays `ownPlays` (non-Scout footsteps), both onto
 * the engine's outside bus so walls muffle them indoors (#719) and Sound mute,
 * MIA hush and hidden-tab suspend cover them. Macross City and space continue
 * through `core/audio/foes` untouched.
 *
 * Taste call (taste:audio): `invid_step` is David's recording (#4382); every
 * level, reach, pitch, trim and pace number is a guess, not yet heard by David
 * (logged in Taste.md).
 */
import type { InvidAct } from '../earth/invidActs';
import { length, sub, type Vec3 } from '../math';
import { CITY_DISTANCE } from './city';
import { FILM_CLIPS, NEW_SFX, filmGain, type FilmSet } from './film';
import { ONFOOT_STEP, POD_STEP, type FoePlay, type PodStep } from './foes';
import { voiceAt, type Ear } from './intruder';
import { MONO_UPMIX_DB } from './invidWeapons';

/** Every Invid kind that walks on Earth. A Royal Command Battloid flies and has none. */
export type InvidStepKind = 'soldier' | 'scout' | 'shockTrooper' | 'enforcer';

/** Non-Scout walking/running Invid kinds that play David's `invid_step` clip (#4382). */
export type NonScoutStepKind = Exclude<InvidStepKind, 'scout'>;

/**
 * David's Invid footstep clip (#4382), as shipped (`assets/audio/sfx/invid_step.ogg`
 * and `.m4a`), measured with ffmpeg's ebur128: 44.1 kHz mono, 0.765 s (sound
 * starts at 0 s with no leading silence), -30.6 LUFS mono (-27.6 LUFS
 * stereo-equivalent via Web Audio unity mono-to-stereo upmix), worst true peak
 * -18.1 dBFS (Ogg).
 */
export const INVID_STEP_CLIP = {
	name: 'invid_step',
	lufs: -30.6,
	peakDb: -18.1,
	seconds: 0.765,
	mono: true
} as const;

/** Stereo-equivalent integrated loudness of `invid_step` played at unity gain. */
export function invidStepStereoLufs(): number {
	return INVID_STEP_CLIP.lufs + (INVID_STEP_CLIP.mono ? MONO_UPMIX_DB : 0);
}

/** One Invid footfall heard on a step, at `at`. */
export interface InvidStepHeard {
	readonly kind: InvidStepKind;
	readonly at: Vec3;
	/**
	 * The Scout right behind the rider on the way into the Earth town (#4337): every
	 * footfall of its run is heard as its foot comes down, whatever the pacing of a pack
	 * (`INVID_STEP_PACE`) would leave out, louder, and short enough not to run into the next.
	 */
	readonly chases?: true;
	/**
	 * A non-skyfall flight landing rather than a walking/running footfall (#4382):
	 * retains the existing Zentraedi landing sound instead of playing `invid_step`.
	 */
	readonly landing?: true;
}

/** How one walking Invid's footfall scales and carries. */
export interface InvidStepSpec {
	/** Share of a Zentraedi battle pod's step loudness (1 = Regult pod, 37 t). */
	readonly loud: number;
	/** Full level within this distance (m)... */
	readonly near: number;
	/** ...half level this many metres past `near`... */
	readonly halfAt: number;
	/** ...and silent from this distance on (m), fading smoothly across the last third. */
	readonly farthest: number;
	/**
	 * Seconds of the Zentraedi clip to play from its foot-down offset; absent plays
	 * to the clip's end. Trimming the long ambient room tail on the smaller walkers
	 * keeps quick strides and packs of sixteen crisp instead of stacking into rumble.
	 */
	readonly duration?: number;
	/** Least ms since the last step for one of its own to play, for a stride quicker than `INVID_STEP_PACE.gapMs`. */
	readonly gapMs?: number;
}

/**
 * Loudness and carry distance by canon size (Canon.md):
 * - Soldier: 2.28 m high, 0.23 t (armour the size of a person — smallest Invid)
 * - Scout: 2.50 m high, 4.5 t
 * - Shock Trooper: 6.40 m high here (canon 4.80, #4289), 11.5 t. On foot most of the time (#3732),
 *   and landing from a flight; nothing here while it flies or is under the ground. Its strides are
 *   463 ms apart chasing and 303 ms on bare sand, and it comes in threes at most, so its own gap
 *   lets one walking alone sound every step
 * - Enforcer: 9.70 m high, 28 t (heaviest Invid, full Zentraedi battle pod weight)
 */
export const INVID_STEP_SPECS: Readonly<Record<InvidStepKind, InvidStepSpec>> = {
	soldier: { loud: 0.2, near: 5, halfAt: 14, farthest: 65, duration: 0.28 },
	scout: { loud: 0.3, near: 6, halfAt: 18, farthest: 95, duration: 0.29 },
	shockTrooper: { loud: 0.55, near: 9, halfAt: 24, farthest: 180, duration: 0.45, gapMs: 140 },
	enforcer: { loud: 1.0, near: 12, halfAt: 30, farthest: 350 }
};

/**
 * Playback tuning for David's `invid_step` clip (#4382) on each non-Scout walker:
 * gentle pitch scaling by size (lighter Soldier slightly higher, Shock Trooper at
 * unity, heavy Enforcer deeper) and crisp tail trims on the quicker walkers.
 */
export const INVID_OWN_STEP: Readonly<
	Record<NonScoutStepKind, { readonly rate: number; readonly duration?: number }>
> = {
	soldier: { rate: 1.12, duration: 0.45 },
	shockTrooper: { rate: 1.0, duration: 0.55 },
	enforcer: { rate: 0.85 }
};

/** Simultaneous `invid_step` voices and edge fades for `src/ui/invidStepAudio.ts` (#4382). */
export const INVID_STEP_AUDIO = {
	voices: { desktop: 3, lowPower: 1 },
	fadeInS: 0.005,
	fadeOutS: 0.04,
	evictFadeS: 0.04
} as const;

/**
 * Crowd pacing so sixteen Scouts chasing at once stay crisp and readable:
 * - Single walkers (Scout ~343 ms, Soldier 500 ms, Enforcer 600 ms) exceed `gapMs`
 *   so every step plays.
 * - A pack of sixteen Scouts is capped to one step per `gapMs`, always choosing
 *   the loudest step in the frame so nearby walkers win over distant Scouts.
 * - Non-Scout walkers (max 2 Soldiers, 3 Shock Troopers, 1 Enforcer) pace on
 *   their own track (`ownGapMs`) so a Scout pack never masks their `invid_step`.
 * - A much louder step (`escalate`× over the last played) cuts through the gap.
 */
export const INVID_STEP_PACE = {
	gapMs: { desktop: 200, lowPower: 250 },
	ownGapMs: { desktop: 120, lowPower: 180 },
	escalate: 1.5,
	perFrame: 1
} as const;

/** How a `chases` step sounds: its loudness over a Scout's own, and seconds of the clip, by how many a tier can sound at once. Guesses (taste:audio). */
export const CHASE_STEP = { loud: 1.7, duration: { desktop: 0.17, lowPower: 0.095 } } as const;

/** One non-Scout Invid footfall to play with David's `invid_step` clip (#4382). */
export interface InvidStepPlay {
	readonly kind: NonScoutStepKind;
	readonly clip: typeof INVID_STEP_CLIP.name;
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
	readonly offset: number;
	/** Absent: play to the clip's end. */
	readonly duration?: number;
}

export interface InvidStepState {
	/** Sim time (ms) when the last Scout/landing Zentraedi step played, or -Infinity. */
	readonly lastMs: number;
	/** Effective gain of the last played Scout/landing step, for louder-cuts-in escalation. */
	readonly lastGain: number;
	/** Sim time (ms) when the last non-Scout `invid_step` played, or -Infinity. */
	readonly lastOwnMs?: number;
	/** Effective gain of the last played non-Scout `invid_step`. */
	readonly lastOwnGain?: number;
}

export const INVID_STEPS_IDLE: InvidStepState = {
	lastMs: -Infinity,
	lastGain: 0,
	lastOwnMs: -Infinity,
	lastOwnGain: 0
};

/** 0..1: how loud an Invid step is at `distance` metres from the ear. */
export function invidStepFalloff(
	distance: number,
	{ near, halfAt, farthest }: Pick<InvidStepSpec, 'near' | 'halfAt' | 'farthest'>
): number {
	if (!(distance >= 0) || !Number.isFinite(distance) || distance >= farthest) return 0;
	const past = Math.max(0, distance - near);
	const base = halfAt / (halfAt + past);
	const tail = Math.min(1, (3 * (farthest - distance)) / farthest);
	return base * tail;
}

export interface HearInvidStepsOptions {
	/** `?foesound=` trim; <= 0 silences steps. */
	readonly level?: number;
	/** 0..1 random draw for subtle pitch jitter. */
	readonly random?: () => number;
	/** Heavy pod step tuning (`POD_STEP`), or null with `?podstep=off`. */
	readonly podStep?: PodStep | null;
	/** Active film sound set (`NEW_SFX`, or `PREVIOUS_SFX` with `?newsfx=off`). */
	readonly set?: FilmSet;
	/** Pilot is out of a Veritech (`listener.soles !== null`, always true on Earth). */
	readonly afoot?: boolean;
	/** Low-power device: slightly wider step spacing to match its 1-voice cap. */
	readonly lowPower?: boolean;
}

/**
 * Turns Earth Invid footfalls at sim time `nowMs`, heard from `ear`, into:
 * - `plays`: Zentraedi-clip `FoePlay[]` for `filmAudio.foes()` (Scouts and flight landings),
 * - `ownPlays`: `invid_step` `InvidStepPlay[]` for `invidStepAudio.play()` (Soldier, Shock Trooper, Enforcer walking/running).
 */
export function hearInvidSteps(
	state: InvidStepState,
	nowMs: number,
	heard: readonly InvidStepHeard[],
	ear: Ear | null,
	{
		level = 1,
		// eslint-disable-next-line robotech/no-wall-clock -- default draw for pitch variety only
		random = Math.random,
		podStep = POD_STEP,
		set = NEW_SFX,
		afoot = true,
		lowPower = false
	}: HearInvidStepsOptions = {}
): {
	readonly state: InvidStepState;
	readonly plays: FoePlay[];
	readonly ownPlays: InvidStepPlay[];
} {
	// A sim clock that went backwards belongs to a new run.
	let lastMs = nowMs < state.lastMs ? -Infinity : state.lastMs;
	let lastGain = nowMs < state.lastMs ? 0 : state.lastGain;
	const prevOwnMs = state.lastOwnMs ?? -Infinity;
	let lastOwnMs = nowMs < prevOwnMs ? -Infinity : prevOwnMs;
	let lastOwnGain = nowMs < prevOwnMs ? 0 : (state.lastOwnGain ?? 0);

	const resetState: InvidStepState = { lastMs, lastGain, lastOwnMs, lastOwnGain };
	if (!ear || !(level > 0) || !heard.length) return { state: resetState, plays: [], ownPlays: [] };

	const scoutOrLand: InvidStepHeard[] = [];
	const nonScoutWalk: (InvidStepHeard & { readonly kind: NonScoutStepKind })[] = [];
	for (const h of heard) {
		if (h.kind === 'scout' || h.landing) scoutOrLand.push(h);
		else nonScoutWalk.push(h as InvidStepHeard & { readonly kind: NonScoutStepKind });
	}

	const plays: FoePlay[] = [];
	const use = set.uses.foeStep;
	if (scoutOrLand.length && use.clips.length) {
		const take = afoot ? ONFOOT_STEP.take : set.footstep;
		const baseGain = afoot
			? filmGain(take.clip, ONFOOT_STEP.lufs) * level
			: filmGain(take.clip, use.lufs) * level * (podStep ? 10 ** (podStep.gainDb / 20) : 1);
		const peakCeiling = 10 ** ((ONFOOT_STEP.peakDb - FILM_CLIPS[take.clip].peakDb) / 20);

		const candidates = scoutOrLand
			.map((h) => {
				const spec = INVID_STEP_SPECS[h.kind];
				const d = Math.hypot(h.at.x - ear.eye.x, h.at.y - ear.eye.y, h.at.z - ear.eye.z);
				const fall = invidStepFalloff(d, spec);
				if (fall <= 0) return null;
				const raw = baseGain * fall * spec.loud * (h.chases ? CHASE_STEP.loud : 1);
				const gain = afoot ? Math.min(raw, peakCeiling) : raw;
				return gain > 0 ? { h, spec, d, gain } : null;
			})
			.filter((c): c is NonNullable<typeof c> => c !== null)
			.sort((a, b) => Number(!!b.h.chases) - Number(!!a.h.chases) || b.gain - a.gain || a.d - b.d);

		const crowdMs = INVID_STEP_PACE.gapMs[lowPower ? 'lowPower' : 'desktop'];
		for (const { h, spec, d, gain } of candidates) {
			if (plays.length >= INVID_STEP_PACE.perFrame) break;
			const cooling = nowMs - lastMs < (spec.gapMs ?? crowdMs);
			if (!h.chases && cooling && gain < lastGain * INVID_STEP_PACE.escalate) continue;
			lastMs = nowMs;
			lastGain = gain;
			const far = Math.min(1, d / 200);
			const duration = h.chases
				? CHASE_STEP.duration[lowPower ? 'lowPower' : 'desktop']
				: spec.duration;
			plays.push({
				kind: 'step',
				clip: take.clip,
				gain,
				pan: voiceAt(h.at, ear).pan,
				rate:
					(podStep?.rate ?? 1) *
					(1 - CITY_DISTANCE.dullBy * far) *
					(1 + (random() * 2 - 1) * CITY_DISTANCE.rateJitter),
				offset: take.from,
				...(duration === undefined ? {} : { duration }),
				...(podStep ? { lowpass: podStep.lowpassHz } : {})
			});
		}
	}

	const ownPlays: InvidStepPlay[] = [];
	if (nonScoutWalk.length) {
		const stereoLufs = invidStepStereoLufs();
		const targetLufs = afoot ? ONFOOT_STEP.lufs : use.lufs;
		const ownBase = 10 ** ((targetLufs - stereoLufs) / 20) * level;
		const ownPeakCeiling = 10 ** ((ONFOOT_STEP.peakDb - INVID_STEP_CLIP.peakDb) / 20);

		const candidates = nonScoutWalk
			.map((h) => {
				const spec = INVID_STEP_SPECS[h.kind];
				const d = Math.hypot(h.at.x - ear.eye.x, h.at.y - ear.eye.y, h.at.z - ear.eye.z);
				const fall = invidStepFalloff(d, spec);
				if (fall <= 0) return null;
				const raw = ownBase * fall * spec.loud;
				const gain = afoot ? Math.min(raw, ownPeakCeiling) : raw;
				return gain > 0 ? { h, spec, d, gain } : null;
			})
			.filter((c): c is NonNullable<typeof c> => c !== null)
			.sort((a, b) => b.gain - a.gain || a.d - b.d);

		const ownGapMs = INVID_STEP_PACE.ownGapMs[lowPower ? 'lowPower' : 'desktop'];
		for (const { h, spec, d, gain } of candidates) {
			if (ownPlays.length >= INVID_STEP_PACE.perFrame) break;
			const gap = spec.gapMs ?? ownGapMs;
			const cooling = nowMs - lastOwnMs < gap;
			if (cooling && gain < lastOwnGain * INVID_STEP_PACE.escalate) continue;
			lastOwnMs = nowMs;
			lastOwnGain = gain;
			const far = Math.min(1, d / 200);
			const own = INVID_OWN_STEP[h.kind];
			ownPlays.push({
				kind: h.kind,
				clip: INVID_STEP_CLIP.name,
				gain,
				pan: voiceAt(h.at, ear).pan,
				rate:
					own.rate *
					(1 - CITY_DISTANCE.dullBy * far) *
					(1 + (random() * 2 - 1) * CITY_DISTANCE.rateJitter),
				offset: 0,
				...(own.duration === undefined ? {} : { duration: own.duration })
			});
		}
	}

	return { state: { lastMs, lastGain, lastOwnMs, lastOwnGain }, plays, ownPlays };
}

/**
 * Walking Scout step positions to play as Zentraedi footsteps: keeps every
 * walking step whatever Options > Experimental > Invid voice is set to, and
 * skips only a flight-landing `step` whose `'land'` sound was already handled
 * by an active Invid voice (or a skyfall touchdown already played via `touched`).
 */
export function unvoicedScoutSteps(
	steps: readonly Vec3[],
	voiced: readonly InvidAct[] | null,
	touched: readonly Vec3[] = []
): readonly Vec3[] {
	if (!steps.length) return steps;
	const skip: Vec3[] = [
		...(voiced ? voiced.filter((a) => a.what === 'land').map((a) => a.at) : []),
		...touched
	];
	if (!skip.length) return steps;
	const used = new Array<boolean>(skip.length).fill(false);
	const kept: Vec3[] = [];
	for (const at of steps) {
		const idx = skip.findIndex((p, i) => !used[i] && length(sub(p, at)) < 0.01);
		if (idx >= 0) used[idx] = true;
		else kept.push(at);
	}
	return kept;
}

/**
 * Classifies a non-Scout Invid's step positions into walking/running footsteps
 * (which play David's `invid_step`, #4382) versus flight landings (which match a
 * `land` tremor for `kind` and keep `landing: true` so their existing landing
 * sound is unchanged). Skyfall touchdowns (`touched`) are excluded because they
 * already play via `foeHeard`.
 */
export function classifyInvidSteps(
	kind: NonScoutStepKind,
	steps: readonly Vec3[],
	touched: readonly Vec3[] = [],
	tremors: readonly { readonly kind: string; readonly who: string; readonly at: Vec3 }[] = []
): InvidStepHeard[] {
	const kept = unvoicedScoutSteps(steps, null, touched);
	if (!kept.length) return [];
	const lands = tremors.filter((t) => t.kind === 'land' && t.who === kind).map((t) => t.at);
	const used = new Array<boolean>(lands.length).fill(false);
	return kept.map((at): InvidStepHeard => {
		const idx = lands.findIndex((p, i) => !used[i] && length(sub(p, at)) < 0.01);
		if (idx >= 0) {
			used[idx] = true;
			return { kind, at, landing: true };
		}
		return { kind, at };
	});
}
