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

export type Form = 'fighter' | 'guardian';

export interface ModeState {
	/** The form it is headed for: the last press decides. */
	readonly form: Form;
	/** 0 is Fighter, 1 is Guardian; the transform runs between. */
	readonly progress: number;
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
	return { form: 'fighter', progress: 0, vy: 0, grounded: false, stride: 0, gait: 0 };
}

/** The transform press: head for the other form, from wherever the transform is. */
export function toggleForm(mode: ModeState): ModeState {
	return { ...mode, form: mode.form === 'fighter' ? 'guardian' : 'fighter' };
}

/** Whether this module steps the craft: anything but a fighter at rest. */
export function grounded(mode: ModeState | null): boolean {
	return !!mode && (mode.form === 'guardian' || mode.progress > 0);
}
