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
import { approach, type Vec3 } from '../math';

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
	grounded: boolean,
	pushes: boolean,
	dtMs: number
): HandJob | undefined {
	if (!was || !(was.how === 'throw' || was.how === 'mine' || was.how === 'beacon')) return was;
	const ms = was.ms + dtMs;
	if (was.how !== 'throw' && (!grounded || (pushes && ms > DOWN_MS))) return undefined;
	return ms < JOB_MS[was.how] ? { ...was, ms } : undefined;
}

/** `job` as others are told of it (core/net). */
export const jobSeen = (job: HandJob | undefined): { readonly job?: Job } =>
	job ? { job: job.how } : {};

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

/** Seconds they go to a job over, and leave it, about a third of the way. */
const EASE = { in: 0.035, out: 0.07 } as const;

/** Where each goes with nothing said of where (another player's): a step ahead, as what is set down is. */
const BY_DEFAULT: Readonly<Record<Working['how'], Vec3>> = {
	throw: { x: 0, y: 0, z: 0 },
	pour: { x: 0, y: 1.1, z: 0.6 },
	scrap: { x: 0, y: 0.8, z: 0.75 },
	mine: { x: 0, y: 0, z: 0.9 },
	beacon: { x: 0, y: 0, z: 0.9 }
};
/** The Use's press toward a throw (ms, core/hold `HOLDS.throw`): the wind-up ends as it does. */
export const WIND_MS = 350;

/** One view's hands, stepped a frame at a time. Empty: they are at nothing. */
export function createHandPoser() {
	/** Those showing, the newest last: what they were at goes as what they are at comes. */
	let all: Working[] = [];
	let was: Job | undefined;
	let timed = 0;
	return {
		step({ job, ms, at }: HandInput, dtMs: number): readonly Working[] {
			timed = job === was ? timed + dtMs : 0;
			was = job;
			const how = job === 'wind' ? 'throw' : job;
			const into = ms ?? timed;
			if (how && all.at(-1)?.how !== how) {
				const { k } = all.find((w) => w.how === how) ?? { k: 0 };
				all = [...all.filter((w) => w.how !== how), { how, k, ms: 0, at: BY_DEFAULT[how] }];
			}
			all = all
				.map((w) =>
					w.how === how
						? {
								how,
								k: approach(w.k, 1, dtMs, EASE.in),
								ms: job === 'wind' ? Math.min(into - WIND_MS, 0) : into,
								at: at ?? BY_DEFAULT[how]
							}
						: { ...w, k: approach(w.k, 0, dtMs, EASE.out) }
				)
				.filter((w) => w.how === how || w.k > 0.005);
			return all;
		}
	};
}
export type HandPoser = ReturnType<typeof createHandPoser>;

/** `?handjobs=off` (#4083), the debug kill switch: none of it drawn, for you and the others. `view`. */
export function pickHandJobs(search: string): boolean {
	const raw = new URLSearchParams(search).get('handjobs')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
