/**
 * The pilot climbing out of the Veritech and back in (#4084). David,
 * 2026-12-30: "Yes, and reverse for climb in", at under half a second each way.
 *
 * Only drawn. The pilot stands beside the machine from the press, to be seen,
 * heard and hit there (core/onfoot/exit), and the controls and the camera are
 * theirs at once: this carries the body drawn from the seat down to those feet,
 * wherever they have got to since, and lands it in #4082's crouch. Climbing in
 * is the same clock run back, from where they stood to the seat, once core has
 * them in it already. Your own pilot (city/footStage) and the others'
 * (mp/remoteCraft) share it. Every number is a guess (Taste.md), not yet seen
 * by David.
 */
import type { Quat, Vec3 } from '../core/math';
import type { PilotPose } from './city/pilotView';

/**
 * The drop takes `flyMs` and the crouch it lands in, until upright, `landMs`
 * more. `hop` m up out of the seat on the way. Feet further than `reach` m from
 * the machine's middle never climbed: whatever moved them, it was not this.
 */
export const CLIMB = { flyMs: 300, landMs: 150, hop: 0.8, reach: 14 } as const;
/** Each way, all of it. */
export const CLIMB_MS = CLIMB.flyMs + CLIMB.landMs;

/**
 * Where the pilot's soles are as they stand up in the seat, off the machine's
 * pivot in its own frame (x to its right, z to its nose): in a Fighter or a
 * Guardian, and in a Battloid, whose cockpit folds down into its chest. Off the
 * committed model (tools/assets/climbSeat.test.ts holds them to it).
 */
export const SEAT = {
	guardian: { x: 0, y: 0, z: 0 },
	battloid: { x: 0, y: 0, z: 0 }
} as const;

/** The machine they climb out of or into: its pivot, its turn, and 0 Fighter or Guardian .. 1 Battloid. */
export interface Climbed {
	readonly at: Vec3;
	readonly turn: Quat;
	readonly stand: number;
}

/** Somebody on foot, where core has them. */
export interface Afoot {
	readonly at: Vec3;
	readonly facing: number;
}

/** The body this frame, part of the way: over whatever pose it would have had (`climbed`). */
export interface Climbing {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly facing: number;
	/** 0 .. 1 off the ground, and m/s up as the air pose reads it. */
	readonly air: number;
	readonly vy: number;
	/** 0 .. 1 into the landing's crouch. */
	readonly land: number;
}

export interface Climber {
	/** They got out, or in, this frame: the next `step` starts it, or turns back the one under way. */
	go(way: Way): void;
	/** None of it any more: they are drawn where core has them. */
	clear(): void;
	/** This frame's. Every frame on foot, climbing or not: getting in starts from where they last stood. Null: not climbing. */
	step(machine: Climbed | null, pilot: Afoot | null, dtMs: number): Climbing | null;
}
export type Way = 'out' | 'in';

/** A stub (#4084): the tests come first. */
export function createClimber(): Climber {
	return { go: () => undefined, clear: () => undefined, step: () => null };
}
export const climbed = (pose: PilotPose, _c: Climbing): PilotPose => pose;
export const standing = (pose: PilotPose): PilotPose => pose;
export const pickClimb = (_search: string): boolean => false;
