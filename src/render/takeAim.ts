/**
 * The Battloid takes aim (#4077; David, 2026-12-30: "I want both hands to be on
 * the gun ... the left hand should be underneath the barrel holding it"): when
 * it fires, the left hand comes up under the barrel, the upper body turns so
 * the gun points where the player aims, the feet plant wide if it stands still,
 * and the shoulders kick with the rounds. View only: this steps how far into
 * the pose it is, render/transform poses it (./gunHold has the hold itself),
 * and no rule reads either. Rounds leave and land where core says.
 */
import type { ModeState } from '../core/guardian/mode';
import type { Vec3 } from '../core/math';
import { ARM_REST } from './armRest';

/** How it gets there and back. Taste guesses (silhouettes). */
export const TAKE_AIM = {
	/** Ms after the last round before the hands come off it: as long as the gun stays level (ARM_REST). */
	quietMs: ARM_REST.quietMs,
	/** Ms into it: under two rounds' gap, so the tracers leave a gun that points at the aim. */
	inMs: 80,
	/** Ms out of it once it stops firing. */
	outMs: 450,
	/** Ms out of it when the hands are wanted (a reach, a car, a grapple) or the machine folds. */
	leaveMs: 130,
	/** Ms for the feet to go wide, and to come back. */
	feetMs: 180,
	/** How much of what is left of the kick each round takes up, and the ms it wears off in. */
	kick: 0.55,
	kickTau: 70
} as const;

/** Whether a Battloid has both hands for the gun: stood up, and no reach, grapple, car or throw that comes first. */
export const handsFree = (mode: ModeState | null): boolean =>
	mode?.form === 'battloid' &&
	mode.stand >= 1 &&
	!mode.reach &&
	!mode.grip &&
	!mode.carry &&
	!mode.threw;

/** What it is told each frame. */
export interface AimCue {
	/** A stood Battloid with nothing in its hands but the gun. */
	readonly ready: boolean;
	/** On its feet, not walking and not kneeling: the feet may go wide. */
	readonly still: boolean;
	/** Rounds that left the gun since the last frame. */
	readonly rounds: number;
	readonly dtMs: number;
}

export interface TakeAim {
	/** 0 as today .. 1 both hands on the gun, before easing. */
	readonly amount: number;
	/** Ms left of the quiet after the last round. */
	readonly quietMs: number;
	/** 0..1 the feet planted wide, before easing. */
	readonly feet: number;
	/** 0..1 how far the shoulders are kicked back. */
	readonly kick: number;
}

export const NO_AIM: TakeAim = { amount: 0, quietMs: 0, feet: 0, kick: 0 };

const toward = (now: number, to: 0 | 1, by: number) =>
	to ? Math.min(1, now + by) : Math.max(0, now - by);

/** The pose a frame on. */
export function stepTakeAim(was: TakeAim, { ready, still, rounds, dtMs }: AimCue): TakeAim {
	const dt = Math.max(0, dtMs);
	const quietMs = !ready ? 0 : rounds > 0 ? TAKE_AIM.quietMs : Math.max(0, was.quietMs - dt);
	const up = quietMs > 0;
	const amount = toward(
		was.amount,
		up ? 1 : 0,
		dt / (up ? TAKE_AIM.inMs : ready ? TAKE_AIM.outMs : TAKE_AIM.leaveMs)
	);
	let kick = was.kick * Math.exp(-dt / TAKE_AIM.kickTau);
	if (ready) for (let i = 0; i < rounds; i++) kick += (1 - kick) * TAKE_AIM.kick;
	return {
		amount,
		quietMs,
		feet: toward(was.feet, up && still ? 1 : 0, dt / TAKE_AIM.feetMs),
		kick: amount > 0 && kick > 1e-3 ? kick : 0
	};
}

const smooth = (k: number) => k * k * (3 - 2 * k);

/** What render/transform poses it by. */
export interface AimPose {
	/** 0..1, eased. */
	readonly amount: number;
	/** 0..1, eased. */
	readonly feet: number;
	readonly kick: number;
	/** The point in the world the barrel points at. */
	readonly target: Vec3;
	readonly dtMs: number;
}

/** The pose at `aim` toward `target`; null for none, or nothing to point at. */
export function aimPose(aim: TakeAim, target: Vec3 | null, dtMs: number): AimPose | null {
	if (!target || aim.amount <= 0) return null;
	return { amount: smooth(aim.amount), feet: smooth(aim.feet), kick: aim.kick, target, dtMs };
}

/** `?takeaim=off` (#4077): `view`, the kill switch: the gun arm level and nothing else, as before. */
export function pickTakeAim(search: string): boolean {
	const raw = new URLSearchParams(search).get('takeaim')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
