/**
 * Earth's Invid footsteps (#3746): every walking Invid uses the Zentraedi's
 * own step clips (core/audio/foes `ONFOOT_STEP` / `POD_STEP`, no new file),
 * scaled by size so smaller Invid are softer and carry less far, and paced so
 * sixteen Scouts at once stay clear and never turn into mush.
 *
 * David (chat, 2026-12-28, on #3433): "use the same step sounds as zentradi -
 * softer / quieter for smaller invid".
 *
 * Engine-free and timed on the sim clock (`run.clock`). `src/ui/filmAudio.ts`
 * (`foes()`) plays the returned `FoePlay[]` on the engine's outside bus, so
 * walls muffle them indoors (#719) and the Sound mute, MIA hush and hidden-tab
 * suspend cover them as today. Macross City and space continue through
 * `core/audio/foes` untouched.
 *
 * Taste call (taste:audio): every level, reach, clip trim and crowd pace here
 * is a guess, not yet heard by David (logged in Taste.md).
 */
import type { InvidAct } from '../earth/invidActs';
import { length, sub, type Vec3 } from '../math';
import { CITY_DISTANCE } from './city';
import { FILM_CLIPS, NEW_SFX, filmGain, type FilmSet } from './film';
import { ONFOOT_STEP, POD_STEP, type FoePlay, type PodStep } from './foes';
import { voiceAt, type Ear } from './intruder';

/** Every Invid kind that walks on Earth. A Royal Command Battloid flies and has none. */
export type InvidStepKind = 'soldier' | 'scout' | 'shockTrooper' | 'enforcer';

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
 * - Shock Trooper: 6.40 m high here (canon 4.80, #4289), 11.5 t. On foot most of the time (#3732), and landing
 *   from a flight; nothing here while it flies or is under the ground. Its strides are 347 ms
 *   apart as it chases and 227 ms on bare sand, and it comes in threes at most, so its own gap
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
 * Crowd pacing so sixteen Scouts chasing at once stay crisp and readable:
 * - Single walkers (Scout ~343 ms, Soldier 500 ms, Enforcer 750 ms) exceed `gapMs`
 *   so every step plays.
 * - A pack of sixteen is capped to one step per `gapMs`, always choosing the loudest
 *   step in the frame so nearby or heavier walkers win over distant Scouts.
 * - A much louder step (`escalate`× over the last played) cuts through the gap, so
 *   a far Scout can never mask a close Scout or an approaching Enforcer.
 */
export const INVID_STEP_PACE = {
	gapMs: { desktop: 200, lowPower: 250 },
	escalate: 1.5,
	perFrame: 1
} as const;

/** How a `chases` step sounds: its loudness over a Scout's own, and seconds of the clip, by how many a tier can sound at once. Guesses (taste:audio). */
export const CHASE_STEP = { loud: 1.7, duration: { desktop: 0.17, lowPower: 0.095 } } as const;

export interface InvidStepState {
	/** Sim time (ms) when the last Invid step played, or -Infinity. */
	readonly lastMs: number;
	/** Effective gain of the last played step, for louder-cuts-in escalation. */
	readonly lastGain: number;
}

export const INVID_STEPS_IDLE: InvidStepState = {
	lastMs: -Infinity,
	lastGain: 0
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
 * Turns Earth Invid footfalls at sim time `nowMs`, heard from `ear`, into
 * Zentraedi-clip `FoePlay[]` for `filmAudio.foes()`.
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
): { readonly state: InvidStepState; readonly plays: FoePlay[] } {
	// A sim clock that went backwards belongs to a new run.
	const current = nowMs < state.lastMs ? INVID_STEPS_IDLE : state;
	if (!ear || !(level > 0) || !heard.length) return { state: current, plays: [] };
	const use = set.uses.foeStep;
	if (!use.clips.length) return { state: current, plays: [] };

	const take = afoot ? ONFOOT_STEP.take : set.footstep;
	const baseGain = afoot
		? filmGain(take.clip, ONFOOT_STEP.lufs) * level
		: filmGain(take.clip, use.lufs) * level * (podStep ? 10 ** (podStep.gainDb / 20) : 1);
	const peakCeiling = 10 ** ((ONFOOT_STEP.peakDb - FILM_CLIPS[take.clip].peakDb) / 20);

	const candidates = heard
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

	if (!candidates.length) return { state: current, plays: [] };

	const crowdMs = INVID_STEP_PACE.gapMs[lowPower ? 'lowPower' : 'desktop'];
	const plays: FoePlay[] = [];
	let { lastMs, lastGain } = current;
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
	return { state: { lastMs, lastGain }, plays };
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
