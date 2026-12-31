/**
 * What the hands do for the jobs somebody has on foot (#4083, move 21). David,
 * 2026-12-30: "Yes, distinct animations. The throw is underhand." A canister drawn
 * back and thrown, one poured into the Cyclone, scrap worked free, a mine set down
 * and the beacon planted.
 *
 * Two parts, as ./reactions. The rules' say which job it is and how far into it,
 * on the pilot's record (`Pilot.job`, ./handJobCauses), so everybody who sees them
 * sees it. Nothing the pilot does reads it, but that somebody at work does not
 * flinch (#4082): each job takes as long as it did, and a shot, a step or letting
 * go ends the pose. The drawing's (`createHandPoser`) is each view's own easing,
 * handed to ./pilotRig (`HAND_POSE`).
 *
 * Every number is a guess (Taste.md), not yet seen by David.
 */
import type { Vec3 } from '../math';

/** The jobs: a throw's wind-up, from the press; the throw; the pour; the salvage; the mine; the beacon. */
export const JOBS = ['wind', 'throw', 'pour', 'scrap', 'mine', 'beacon'] as const;
export type Job = (typeof JOBS)[number];

export interface HandJob {
	readonly how: Job;
	/** Ms into it: a pour's into this canister, a salvage's all that is done of it. */
	readonly ms: number;
	/** What the hands go to, in the world (m): the filler, the part, the foot of what is set down. Absent: nothing. */
	readonly at?: Vec3;
}

/** Those that go on by themselves once begun, and for how long (ms): a throw's follow-through, and the two the pilot stays down for (earth/mines `crouchMs`, beacon `plantCrouchMs`). */
export const JOB_MS = { throw: 450, mine: 700, beacon: 700 } as const;
/** What is set down is out of the hand this long after the press is done (ms): from then on a step away ends it. */
export const DOWN_MS = 260;

/** `was` a step on: over in its time, off the ground, or with a direction pressed once the thing is down. */
export function jobOn(
	was: HandJob | undefined,
	_grounded: boolean,
	_pushes: boolean,
	_dtMs: number
): HandJob | undefined {
	return was;
}

/** `job` as others are told of it (core/net). */
export const jobSeen = (_job: HandJob | undefined): { readonly job?: Job } => ({});

/** One job as the body does it this frame (./pilotRig PilotBodyInput). */
export interface Working {
	readonly how: Exclude<Job, 'wind'>;
	/** How much of it, 0 .. 1. */
	readonly k: number;
	/** Ms into it; under 0 in a throw's wind-up, 0 as it leaves the hand. */
	readonly ms: number;
	/** What the hands go to, in the model's frame from its floor (m): +z ahead, +x to its left. */
	readonly at: Vec3;
}

export interface HandInput {
	readonly job: Job | undefined;
	/** Ms into it, as `HandJob`. Absent (another player's): timed here from when it is first seen. */
	readonly ms?: number | undefined;
	/** In the model's frame. Absent: where it is by default. */
	readonly at?: Vec3 | undefined;
}

/** One view's hands, stepped a frame at a time. Empty: they are at nothing. */
export function createHandPoser() {
	return { step: (_input: HandInput, _dtMs: number): readonly Working[] => [] };
}
export type HandPoser = ReturnType<typeof createHandPoser>;

/** `?handjobs=off` (#4083), the debug kill switch: none of it drawn, for you and the others. `view`. */
export function pickHandJobs(_search: string): boolean {
	return true;
}
