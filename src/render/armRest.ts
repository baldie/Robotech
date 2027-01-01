/**
 * The Battloid's arms at ease (#2885): stood idle, it holds the gun pod near
 * its body, angled up and away from the head, and lets the free arm hang with
 * the fist by the hip; anything else it does brings the arms back to the clip's
 * own pose, held out ahead. View only: main.ts reads the run, render/transform
 * poses the arms, and no rule reads either. The rounds' own line and the gun's
 * cover checks are core's (core/guardian/view BATTLOID_MUZZLE).
 */
import { IDLE_GAIT } from '../core/guardian/arms';

export { standsIdle } from '../core/guardian/arms';

/** Which way an arm's two bones run: x to its right, y up, z ahead. */
interface ArmPose {
	/** Shoulder to elbow. */
	readonly upper: readonly [number, number, number];
	/** Elbow to wrist: the hand, and the gun pod in it, go with it. */
	readonly fore: readonly [number, number, number];
}

/** The pose, off the ticket's words; a taste guess (silhouettes). */
export const ARMS_AT_EASE: { readonly gun: ArmPose; readonly free: ArmPose } = {
	/** The elbow in by the ribs, the forearm and the barrel about 45 degrees up, a little outward. */
	gun: { upper: [0.08, -1, 0.25], fore: [0.28, 0.7, 0.68] },
	/** Hanging, bent a little at the elbow. */
	free: { upper: [-0.12, -1, -0.05], fore: [-0.04, -0.89, 0.45] }
};

/** With the New Veritech's bigger gun (#4479): the elbow further ahead, so the gun's tail clears the chest. */
export const GU11_AT_EASE: typeof ARMS_AT_EASE = {
	...ARMS_AT_EASE,
	gun: { upper: [0.16, -1, 0.5], fore: [0.28, 0.7, 0.68] }
};

/** How the arms get there and back. Taste guesses (silhouettes). */
export const ARM_REST = {
	/** Ms after the last round before the gun comes back up: a burst's gaps never wave it about. */
	quietMs: 600,
	/** Ms to settle into the pose. */
	restMs: 550,
	/** Ms out of it, into a walk, a crouch or a reach. */
	leaveMs: 220,
	/** Ms out of it to fire: about one round's gap, so the tracers leave a level barrel. */
	fireMs: 60,
	/** The walk (core's `gait`, 0..1) below which it counts as stood still. */
	gait: IDLE_GAIT
} as const;

/** What the arms are told each frame. */
export interface ArmCue {
	/** Stood idle (`standsIdle`). */
	readonly idle: boolean;
	/** A round left the gun since the last frame. */
	readonly fired: boolean;
	readonly dtMs: number;
}

export interface ArmRest {
	/** 0 the clip's pose .. 1 at ease, before easing. */
	readonly amount: number;
	/** Ms left of the quiet after the last round. */
	readonly quietMs: number;
}

export const ARMS_OUT: ArmRest = { amount: 0, quietMs: 0 };

/** The arms a frame on: toward the pose while idle and quiet, else out of it. */
export function stepArmRest(rest: ArmRest, { idle, fired, dtMs }: ArmCue): ArmRest {
	const dt = Math.max(0, dtMs);
	const quietMs = fired ? ARM_REST.quietMs : Math.max(0, rest.quietMs - dt);
	const by =
		quietMs > 0 ? -dt / ARM_REST.fireMs : dt / (idle ? ARM_REST.restMs : -ARM_REST.leaveMs);
	return { amount: Math.min(1, Math.max(0, rest.amount + by)), quietMs };
}

/** What render/transform poses the arms by: slow out of either pose and slow into the other. */
export const easedRest = ({ amount: k }: ArmRest): number => k * k * (3 - 2 * k);
