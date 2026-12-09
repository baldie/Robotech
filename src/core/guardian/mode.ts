/**
 * Guardian mode's state and switch (#218), the small part every boot reads:
 * whether it is on, and the run's `mode` field. The movement itself
 * (./guardian) and its camera and thuds (./view) load only when it is on.
 */
import { G } from '../arrival/debris';
import type { Biome } from '../city/pick';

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
	 * Battloid (#219): present only with Battloid mode on, and then the stand
	 * press stands Guardian up into it. Absent, there is no third form.
	 */
	battloid?: BattloidTuning;
}

/**
 * Battloid's own numbers (#219): what changes when Guardian stands up. Each
 * replaces Guardian's, eased in as it stands (`tuningAt`). Taste guesses
 * (silhouettes and pacing, ship-and-log): taller, slower, heavier footfalls.
 */
export interface BattloidTuning {
	/** Seconds to stand up from Guardian, or to crouch back. */
	transformSeconds: number;
	/** The pivot's height above the soles in the Battloid pose, off the `battloid` asset. */
	footHeight: number;
	walkSpeed: number;
	reverseSpeed: number;
	dashSpeed: number;
	turnRate: number;
	groundResponse: number;
	stepUp: number;
	strideLength: number;
	maxCadence: number;
	turnStride: number;
	swing: number;
	bob: number;
}

export const defaultGuardianTuning: GuardianTuning = {
	transformSeconds: 1.1,
	gravity: G,
	walkSpeed: 26,
	reverseSpeed: 10,
	dashSpeed: 55,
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
	takeoffPitch: 14
};

export const defaultBattloidTuning: BattloidTuning = {
	transformSeconds: 1.3,
	footHeight: 11.37,
	walkSpeed: 15,
	reverseSpeed: 7,
	dashSpeed: 40,
	turnRate: 95,
	groundResponse: 0.6,
	stepUp: 1.6,
	strideLength: 6.5,
	maxCadence: 1.6,
	turnStride: 4,
	swing: 0.42,
	bob: 0.5
};

/**
 * The tuning in force at `stand` (0 Guardian .. 1 Battloid): Battloid's
 * numbers eased in over Guardian's. Without Battloid, Guardian's as they are.
 */
export function tuningAt(t: GuardianTuning, stand: number): GuardianTuning {
	const b = t.battloid;
	if (!b || stand <= 0) return t;
	const k = Math.min(1, stand);
	const mix = (key: keyof BattloidTuning) => t[key] + (b[key] - t[key]) * k;
	return {
		...t,
		footHeight: mix('footHeight'),
		walkSpeed: mix('walkSpeed'),
		reverseSpeed: mix('reverseSpeed'),
		dashSpeed: mix('dashSpeed'),
		turnRate: mix('turnRate'),
		groundResponse: mix('groundResponse'),
		stepUp: mix('stepUp'),
		strideLength: mix('strideLength'),
		maxCadence: mix('maxCadence'),
		turnStride: mix('turnStride'),
		swing: mix('swing'),
		bob: mix('bob')
	};
}

/**
 * Battloid mode (#219): its Experimental switch, or `?battloid=on` as the
 * debug word. It adds a form to Guardian wherever Guardian runs, so it reads
 * no biome of its own: main.ts gives it to whatever has Guardian.
 */
export function pickBattloid(search: string): boolean {
	const raw = new URLSearchParams(search).get('battloid')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * Guardian is always there in the city (#251, David's verdict A; its
 * Experimental switch is gone), and only there: there is no ground in space.
 * `?guardian=off` stays as a debug kill switch.
 */
export function pickGuardian(search: string, biome: Biome): GuardianTuning | null {
	if (biome !== 'city') return null;
	const raw = new URLSearchParams(search).get('guardian')?.trim().toLowerCase();
	return raw === 'off' || raw === '0' || raw === 'false' ? null : { ...defaultGuardianTuning };
}

export type Form = 'fighter' | 'guardian' | 'battloid';

export interface ModeState {
	/** The form it is headed for: the last press decides. */
	readonly form: Form;
	/** 0 is Fighter, 1 is Guardian; the transform runs between. */
	readonly progress: number;
	/**
	 * 0 is Guardian, 1 is Battloid (#219): the second unfolding, which runs
	 * only with the legs fully down (progress 1). Always 0 without Battloid.
	 */
	readonly stand: number;
	/** Vertical speed, m/s, while this steps the craft. */
	readonly vy: number;
	/** Feet on something. */
	readonly grounded: boolean;
	/** Footfalls so far, fractional: the walk cycle's phase. */
	readonly stride: number;
	/** 0..1: how much the legs are walking, eased so they settle when it stops. */
	readonly gait: number;
}

export function createMode(): ModeState {
	return { form: 'fighter', progress: 0, stand: 0, vy: 0, grounded: false, stride: 0, gait: 0 };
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

/** Whether this module steps the craft: anything but a fighter at rest. */
export function grounded(mode: ModeState | null): boolean {
	return !!mode && (mode.form !== 'fighter' || mode.progress > 0 || mode.stand > 0);
}
