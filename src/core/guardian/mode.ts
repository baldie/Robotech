/**
 * Guardian mode's state and switch (#218), the small part every boot reads:
 * whether it is on, and the run's `mode` field. The movement itself
 * (./guardian) and its camera and thuds (./view) load only when it is on.
 */
import { G } from '../arrival/debris';
import type { Biome } from '../city/pick';
import { smoothstep } from '../math';
import { defaultCarryTuning, type Carry, type CarryTuning } from './carry';
import type { Threw } from './carThrow';
import { defaultCoverTuning, pickCrouch, type CoverTuning } from './cover';
import { defaultGrappleTuning, pickGrapple, type GrappleTuning, type Grip } from './grapple';
import { defaultHopTuning, pickHopTuning, type HopTuning } from './hop';
import { defaultReachTuning, pickReach, type ReachState, type ReachTuning } from './reach';

export interface GuardianTuning {
	/** Seconds for the whole transform, either way. */
	transformSeconds: number;
	/** m/s^2: the city's own (#215, arrival/debris G), so a Guardian falls as the debris does. */
	gravity: number;
	/** Ground speed (m/s) at full throttle, or with the stick pushed forward. */
	walkSpeed: number;
	/** Pulling the stick back walks it backward, this fast. */
	reverseSpeed: number;
	/** Boost on the ground: the thrusters skate it, feet planted. */
	dashSpeed: number;
	/** Sideways (#657): A/D, the left stick's x, the first thumb's, this fast at full. */
	strafeSpeed: number;
	/** Degrees per second, from the turn and the roll inputs alike. */
	turnRate: number;
	/** Seconds to reach a new ground speed: the weight. */
	groundResponse: number;
	/** Seconds to shed speed in the air: the transform is an air brake. */
	airResponse: number;
	/** Upward m/s^2 from the leg thrusters while boost is held in the air. */
	hoverThrust: number;
	/** Seconds for a banked fighter to level out into Guardian. */
	levelSeconds: number;
	/**
	 * Height (m) of the pivot (the model's centre) above the soles in the
	 * Guardian pose, measured off the `guardian` asset (#218).
	 */
	footHeight: number;
	/** A ledge this high (m) is stepped onto rather than walked into. */
	stepUp: number;
	/** Metres per footfall at a slow walk. */
	strideLength: number;
	/** The most footfalls a second: faster than this the stride lengthens instead. */
	maxCadence: number;
	/** Turning in place stomps too: metres of stride per radian turned. */
	turnStride: number;
	/** How far (radians) each leg swings fore and aft about its hip. */
	swing: number;
	/** How far (m) the body drops onto each footfall. */
	bob: number;
	/** Landing slower than this (m/s) is a step down, not a thud. */
	thudSpeed: number;
	/** Taking off: the climb (m/s) and nose-up (degrees) it leaves the street with. */
	takeoffClimb: number;
	takeoffPitch: number;
	/**
	 * Parked (#398): stopped (or with the pilot out), Guardian plants its feet.
	 * Under `parkSpeed` m/s with no stick or turn held, the legs ease down over
	 * `parkSeconds` into the standing pose; they ease back over `unparkSeconds`
	 * before the walk or the fold. `parkFootHeight` is the pivot's height over
	 * the soles in that pose, off the `battloid` asset's leg geometry. Taste
	 * guesses (silhouettes and pacing, ship-and-log).
	 */
	parkSpeed: number;
	parkSeconds: number;
	unparkSeconds: number;
	parkFootHeight: number;
	/** Seconds for the canopy to swing open or shut as the pilot gets out or in (#398). */
	canopySeconds: number;
	/** Battloid (#219): the third form, what changes as Guardian stands up into it. */
	battloid: BattloidTuning;
	/** Battloid's crouch (#689, #1108, ./cover); absent or null with `?crouch=off`. */
	cover?: CoverTuning | null;
	/** Battloid's thruster hop (#705, ./hop); absent or null with `?hop=off`. */
	hop?: HopTuning | null;
	/** Battloid reaches in (#701, ./reach); absent or null with `?reach=off`. */
	reach?: ReachTuning | null;
	/** Battloid grapples and throws a foe (#2313, ./grapple); absent or null with `?grapple=off`. */
	grapple?: GrappleTuning | null;
	/** Battloid carries a car overhead and pitches it (#2356, #2843, ./carry); absent or null with the grapple's `?grapple=off`. */
	carry?: CarryTuning | null;
}

/**
 * Battloid's own numbers (#219): what changes when Guardian stands up. Each
 * replaces Guardian's, eased in as it stands (`tuningAt`). Taste guesses
 * (silhouettes and pacing, ship-and-log): taller, heavier footfalls, but
 * quicker on its feet than Guardian (#789): it walks, strafes and turns faster.
 */
export interface BattloidTuning {
	/** Seconds to stand up from Guardian, or to crouch back. */
	transformSeconds: number;
	/** The pivot's height above the soles in the Battloid pose, off the `battloid` asset. */
	footHeight: number;
	walkSpeed: number;
	reverseSpeed: number;
	dashSpeed: number;
	strafeSpeed: number;
	turnRate: number;
	groundResponse: number;
	/**
	 * Upward m/s^2 with boost held in the air (#705): none. Guardian's leg
	 * thrusters out-lift gravity; a Battloid's only lift is its hop (./hop).
	 */
	hoverThrust: number;
	stepUp: number;
	strideLength: number;
	maxCadence: number;
	turnStride: number;
	swing: number;
	bob: number;
}

export const defaultBattloidTuning: BattloidTuning = {
	transformSeconds: 1.3,
	footHeight: 11.37,
	walkSpeed: 34,
	reverseSpeed: 14,
	dashSpeed: 70,
	strafeSpeed: 19,
	turnRate: 130,
	groundResponse: 0.6,
	hoverThrust: 0,
	stepUp: 1.6,
	strideLength: 6.5,
	maxCadence: 1.6,
	turnStride: 4,
	swing: 0.42,
	bob: 0.5
};

/** `?battloidpace=old` (#789): Battloid as #219 shipped it, slower than Guardian. */
export const oldBattloidPace: BattloidTuning = {
	transformSeconds: 1.3,
	footHeight: 11.37,
	walkSpeed: 15,
	reverseSpeed: 7,
	dashSpeed: 40,
	strafeSpeed: 9,
	turnRate: 95,
	groundResponse: 0.6,
	hoverThrust: 0,
	stepUp: 1.6,
	strideLength: 6.5,
	maxCadence: 1.6,
	turnStride: 4,
	swing: 0.42,
	bob: 0.5
};

export const defaultGuardianTuning: GuardianTuning = {
	transformSeconds: 1.1,
	gravity: G,
	walkSpeed: 26,
	reverseSpeed: 10,
	dashSpeed: 55,
	strafeSpeed: 14,
	turnRate: 80,
	groundResponse: 0.45,
	airResponse: 0.9,
	hoverThrust: 19,
	levelSeconds: 0.18,
	footHeight: 6.47,
	stepUp: 1.2,
	strideLength: 7,
	maxCadence: 2.2,
	turnStride: 5,
	swing: 0.32,
	bob: 0.35,
	thudSpeed: 4,
	takeoffClimb: 14,
	takeoffPitch: 14,
	parkSpeed: 3,
	parkSeconds: 0.8,
	unparkSeconds: 0.5,
	parkFootHeight: 7.9,
	canopySeconds: 0.9,
	battloid: defaultBattloidTuning,
	cover: defaultCoverTuning,
	hop: defaultHopTuning,
	reach: defaultReachTuning,
	grapple: defaultGrappleTuning,
	carry: defaultCarryTuning
};

/**
 * The tuning in force at `stand` (0 Guardian .. 1 Battloid): Battloid's
 * numbers eased in over Guardian's. `crouch` (#689, 0..1) takes a Battloid's
 * pivot down onto its knee.
 */
export function tuningAt(t: GuardianTuning, stand: number, park = 0, crouch = 0): GuardianTuning {
	const b = t.battloid;
	if (stand <= 0) {
		// Parked (#398): only the pivot's height changes, with the legs' pose.
		if (park <= 0) return t;
		return {
			...t,
			footHeight: t.footHeight + (t.parkFootHeight - t.footHeight) * smoothstep(0, 1, park)
		};
	}
	const k = Math.min(1, stand);
	const mix = (key: keyof BattloidTuning) => t[key] + (b[key] - t[key]) * k;
	const kneel = t.cover && crouch > 0 && k >= 1 ? smoothstep(0, 1, Math.min(1, crouch)) : 0;
	return {
		...t,
		footHeight: mix('footHeight') + (kneel ? (t.cover!.footHeight - b.footHeight) * kneel : 0),
		walkSpeed: mix('walkSpeed'),
		reverseSpeed: mix('reverseSpeed'),
		dashSpeed: mix('dashSpeed'),
		strafeSpeed: mix('strafeSpeed'),
		turnRate: mix('turnRate'),
		groundResponse: mix('groundResponse'),
		hoverThrust: mix('hoverThrust'),
		stepUp: mix('stepUp'),
		strideLength: mix('strideLength'),
		maxCadence: mix('maxCadence'),
		turnStride: mix('turnStride'),
		swing: mix('swing'),
		bob: mix('bob')
	};
}

/**
 * Guardian is always there in the city (#251, David's verdict A; its
 * Experimental switch is gone), and only there: there is no ground in space.
 * `?guardian=off` stays as a debug kill switch.
 */
export function pickGuardian(search: string, biome: Biome): GuardianTuning | null {
	if (biome === 'space') return null;
	const raw = new URLSearchParams(search).get('guardian')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	if (raw === 'off' || raw === '0' || raw === 'false') return null;
	// Cover (#689) and the hop (#705, high since #2414): standard, `?crouch=off` and `?hop=off` the kill switches.
	// Reaching in (#701): standard, `?reach=off` the kill switch.
	// Battloid's pace (#789): faster than Guardian, `?battloidpace=old` the kill switch.
	const oldPace = new URLSearchParams(search).get('battloidpace')?.trim() === 'old';
	return {
		...defaultGuardianTuning,
		battloid: oldPace ? oldBattloidPace : defaultBattloidTuning,
		cover: pickCrouch(search) ? defaultCoverTuning : null,
		hop: pickHopTuning(search),
		reach: pickReach(search) ? defaultReachTuning : null,
		// Grapple and throw (#2313): standard since #2476, `?grapple=off` the kill switch.
		grapple: pickGrapple(search) ? defaultGrappleTuning : null,
		// The car carried and hurled (#2356): the grapple's kill switch, one for both.
		carry: pickGrapple(search) ? defaultCarryTuning : null
	};
}

export type Form = 'fighter' | 'guardian' | 'battloid';

export interface ModeState {
	/** The form it is headed for: the last press decides. */
	readonly form: Form;
	/** 0 is Fighter, 1 is Guardian; the transform runs between. */
	readonly progress: number;
	/**
	 * 0 is Guardian, 1 is Battloid (#219): the second unfolding, which runs
	 * only with the legs fully down (progress 1).
	 */
	readonly stand: number;
	/** Vertical speed, m/s, while this steps the craft. */
	readonly vy: number;
	/** Sideways speed (#657), m/s, right positive, against the heading. Absent reads as 0. */
	readonly side?: number;
	/** Feet on something. */
	readonly grounded: boolean;
	/** Footfalls so far, fractional: the walk cycle's phase. */
	readonly stride: number;
	/** 0..1: how much the legs are walking, eased so they settle when it stops. */
	readonly gait: number;
	/**
	 * 0..1 (#398): how far the legs have come down into the standing pose, for a
	 * Guardian that is stopped or has its pilot out. Only in Guardian, on the ground.
	 */
	readonly park: number;
	/** 0..1 (#398): the canopy's swing, 0 shut, 1 open, while the pilot is out. */
	readonly canopy: number;
	/** In cover (#689, ./cover): the player took it and has not moved since. Absent reads as false. */
	readonly cover?: boolean;
	/** 0..1 (#689): how far down onto its knee. Absent reads as 0. */
	readonly crouch?: number;
	/** Ms left up out of cover after firing from it, before it ducks back (#689). */
	readonly peekMs?: number;
	/** Seconds left in the hop's burn (#705, ./hop). Absent reads as 0. */
	readonly hop?: number;
	/** A reach in through a window, a door or into rubble, under way (#701, ./reach). Absent: none. */
	readonly reach?: ReachState;
	/** A foe in its hands, being overpowered (#2313, ./grapple). Absent: none. */
	readonly grip?: Grip;
	/** A car in its hands (#2356, ./carry). Absent: none. */
	readonly carry?: Carry;
	/** A car just pitched (#2843, ./carThrow): the arm following through, the push back. Absent: none. */
	readonly threw?: Threw;
}

export function createMode(): ModeState {
	return {
		form: 'fighter',
		progress: 0,
		stand: 0,
		vy: 0,
		grounded: false,
		stride: 0,
		gait: 0,
		park: 0,
		canopy: 0
	};
}

/**
 * The transform's tap (#218, #315): a fighter heads for Guardian; Guardian
 * flies back to the fighter; Battloid crouches down to Guardian, one step.
 */
export function tapForm(mode: ModeState): ModeState {
	const form =
		mode.form === 'fighter' ? 'guardian' : mode.form === 'guardian' ? 'fighter' : 'guardian';
	return { ...mode, form };
}

/**
 * The transform's hold (#315, only with Battloid on; core/run checks the
 * tuning): a fighter or Guardian heads for Battloid, a fighter through
 * Guardian. Held in Battloid it goes all the way back to the fighter,
 * crouching through Guardian on the way: the hold always means the far end.
 */
export function holdForm(mode: ModeState): ModeState {
	return { ...mode, form: mode.form === 'battloid' ? 'fighter' : 'battloid' };
}

/**
 * The Battloid button (#324, touch only): Guardian stands up and Battloid
 * crouches back to Guardian; a fighter heads for Battloid through Guardian.
 * Every form is a plain tap away on a phone, with no hold.
 */
export function battloidForm(mode: ModeState): ModeState {
	return { ...mode, form: mode.form === 'battloid' ? 'guardian' : 'battloid' };
}

/**
 * Whether this module steps the craft: anything but a fighter at rest. Not
 * "on the ground": a Fighter on the spare's wheels is not grounded (#1140,
 * run.ts `airborne`), and Guardian hovering is.
 */
export function grounded(mode: ModeState | null): boolean {
	return !!mode && (mode.form !== 'fighter' || mode.progress > 0 || mode.stand > 0);
}

/**
 * One step of the fold back to Fighter with nobody at the controls (#2877):
 * the autopilot has it at the breach. Off its knee and its feet, down from
 * Battloid's stand, then the legs fold, on `stepGuardian`'s clocks.
 */
export function foldStep(mode: ModeState, dtMs: number, tuning: GuardianTuning): ModeState {
	const dt = dtMs / 1000;
	const unparking = mode.park > 0 || (mode.crouch ?? 0) > 0;
	const next = {
		...mode,
		form: 'fighter' as const,
		vy: 0,
		grounded: false,
		park: Math.max(0, mode.park - dt / tuning.unparkSeconds),
		...(mode.crouch !== undefined ? { crouch: 0 } : {}),
		...(mode.side !== undefined ? { side: 0 } : {}),
		...(mode.hop !== undefined ? { hop: 0 } : {})
	};
	if (unparking) return next;
	if (mode.stand > 0)
		return { ...next, stand: Math.max(0, mode.stand - dt / tuning.battloid.transformSeconds) };
	return { ...next, progress: Math.max(0, mode.progress - dt / tuning.transformSeconds) };
}

/**
 * The machine's legs are fully down (#1400): Guardian or Battloid, the
 * transform finished. What may take a supply from its legs (run.ts scavenge):
 * a Fighter, or one partway through the transform either way, is still a
 * fighter flying over, and leaves the crate and its beam lying.
 */
export function legsDown(mode: ModeState | null): boolean {
	return !!mode && mode.progress >= 1;
}
