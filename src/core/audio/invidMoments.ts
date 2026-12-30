/**
 * David's first six Invid sounds (#3956, his list on #3748), on Earth: a Royal
 * Command Battloid's engine and its missile pods opening, an Enforcer or a
 * Battloid destroyed, and a Shock Trooper digging along and bursting out.
 *
 * Engine-free: which Invid is heard doing what, how loud and from which side.
 * src/ui/invidMomentAudio plays it on the outside bus, so walls dull it as they
 * did the stand-ins. The two that go on (`INVID_LOOPS`) are read off the Invid's
 * records each frame; the rest answer core's events. Nothing here changes either.
 *
 * Taste call (taste:audio): the sounds are David's; every level, distance and
 * cap is a guess, not yet heard by him.
 */
import type { Scout } from '../earth/scout';
import { isDown } from '../combat/damage';
import type { Vec3 } from '../math';
import type { Ear } from './intruder';
import { weaponFalloff, weaponPan } from './invidWeapons';

/**
 * The shipped clips as encoded, measured with ffmpeg's ebur128: loudness
 * (LUFS), the worse true peak of the Ogg and the AAC (dBFS) and length (s; a
 * loop's own, without its guards).
 */
export const INVID_MOMENT_CLIPS = {
	earth_battloid_engine_loop: { lufs: -22.4, peakDb: -8.1, seconds: 2.56 },
	earth_trooper_dig_loop: { lufs: -32, peakDb: -14.4, seconds: 2.667 },
	earth_battloid_pods: { lufs: -22.3, peakDb: -2.4, seconds: 0.805 },
	earth_invid_big_down: { lufs: -13.6, peakDb: -1.3, seconds: 2.15 },
	earth_trooper_burst_1: { lufs: -17.7, peakDb: -2.8, seconds: 2.335 },
	earth_trooper_burst_2: { lufs: -16.8, peakDb: -3.9, seconds: 2.87 }
} as const;
export type InvidMomentClip = keyof typeof INVID_MOMENT_CLIPS;

export type InvidLoopMoment = 'engine' | 'dig';
export type InvidOnceMoment = 'pods' | 'bigDown' | 'burst';
export type InvidMoment = InvidLoopMoment | InvidOnceMoment;

interface MomentSpec {
	/** Its takes: more than one take turns. */
	readonly clips: readonly InvidMomentClip[];
	/** How loud within `near` (LUFS). */
	readonly lufs: number;
	/** Full level this near (m), half this much further on, and gone by `far`. */
	readonly near: number;
	readonly halfAt: number;
	readonly far: number;
	/** How many sound at once. */
	readonly voices: { readonly desktop: number; readonly lowPower: number };
}

export const INVID_MOMENTS: Readonly<Record<InvidMoment, MomentSpec>> = {
	// Heard before it is seen, under everything it does.
	engine: {
		clips: ['earth_battloid_engine_loop'],
		lufs: -21,
		near: 18,
		halfAt: 40,
		far: 280,
		voices: { desktop: 2, lowPower: 1 }
	},
	// Near you, and no further: it says one is under your street.
	dig: {
		clips: ['earth_trooper_dig_loop'],
		lufs: -22,
		near: 10,
		halfAt: 22,
		far: 110,
		voices: { desktop: 2, lowPower: 1 }
	},
	// A warning: its missiles reach 75 m.
	pods: {
		clips: ['earth_battloid_pods'],
		lufs: -21,
		near: 40,
		halfAt: 70,
		far: 260,
		voices: { desktop: 2, lowPower: 1 }
	},
	burst: {
		clips: ['earth_trooper_burst_1', 'earth_trooper_burst_2'],
		lufs: -17,
		near: 15,
		halfAt: 45,
		far: 300,
		voices: { desktop: 2, lowPower: 1 }
	},
	// The reward for the hardest kills: it carries across the town.
	bigDown: {
		clips: ['earth_invid_big_down'],
		lufs: -14,
		near: 35,
		halfAt: 120,
		far: 900,
		voices: { desktop: 2, lowPower: 1 }
	}
};

/** One sounding keeps its voice until another is this much louder: two as far off never swap back and forth. */
const KEEPS = 1.25;
/** Slower than this under the ground (m/s), it lies in wait and is not heard. */
const DIGS = 0.5;

/** Linear gain for `clip` of `moment`, right beside it. */
export function momentLevel(moment: InvidMoment, clip: InvidMomentClip): number {
	return 10 ** ((INVID_MOMENTS[moment].lufs - INVID_MOMENT_CLIPS[clip].lufs) / 20);
}

/** What is left at `at` of a `moment`'s level, 0..1. */
export function momentCarries(moment: InvidMoment, at: Vec3, ear: Ear | null): number {
	if (!ear) return 0;
	const { eye } = ear;
	return weaponFalloff(Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z), INVID_MOMENTS[moment]);
}

/** Which side `at` is on, -1..1: centred right beside it. */
export const momentPan = weaponPan;

/** Whether `s` makes `loop` go on now: a Battloid off the ground, or a Shock Trooper on its way under it. */
export function goesOn(loop: InvidLoopMoment, s: Scout): boolean {
	if (isDown(s.health)) return false;
	if (loop === 'engine') return s.royal?.phase === 'air' || s.royal?.phase === 'lands';
	return s.trooper?.phase === 'under' && s.speed > DIGS;
}

/** Whether the Battloid `id` still has its pods open. */
export const podsOpen = (scouts: readonly Scout[], id: number): boolean =>
	scouts.some((s) => s.id === id && !isDown(s.health) && s.royal?.act?.kind === 'pods');

/** One Invid's loop, for this frame. */
export interface InvidLoopVoice {
	readonly id: number;
	readonly gain: number;
	readonly pan: number;
	/** Its pitch: no two quite alike, so two together never beat as one. */
	readonly rate: number;
}

/**
 * Who is heard in `loop`: the nearest few, those already `sounding` first of two
 * much as near, and all together no louder than one right beside you.
 */
export function loopVoices(
	loop: InvidLoopMoment,
	scouts: readonly Scout[],
	ear: Ear | null,
	sounding: ReadonlySet<number>,
	lowPower: boolean
): InvidLoopVoice[] {
	const { clips, voices } = INVID_MOMENTS[loop];
	const heard = scouts
		.filter((s) => goesOn(loop, s))
		.map((s) => ({ s, by: momentCarries(loop, s.position, ear) }))
		.filter(({ by }) => by > 0)
		.map((h) => ({ ...h, rank: h.by * (sounding.has(h.s.id) ? KEEPS : 1) }))
		.sort((a, b) => b.rank - a.rank)
		.slice(0, voices[lowPower ? 'lowPower' : 'desktop']);
	const power = heard.reduce((sum, { by }) => sum + by * by, 0);
	const level = momentLevel(loop, clips[0]!) / Math.sqrt(Math.max(1, power));
	return heard.map(({ s, by }) => ({
		id: s.id,
		gain: by * level,
		pan: momentPan(s.position, ear),
		rate: 1 + (((s.id * 7) % 5) - 2) * 0.02
	}));
}
