/**
 * The ground shaking under the pilot on foot (#791): a building near you hit,
 * a walker's foot coming down. Machines keep their camera; on foot you are
 * small, and the world should say so. Both go through the same graze shake
 * (render/graze jolt), which keeps the stronger of overlapping kicks and never
 * their sum, so these, the collapse rumble (#581) and the ship-hit shiver
 * (#743) share one decaying shake and cannot stack into nausea.
 *
 * #960: the on-foot shoulder camera never went through the graze's `frame`,
 * so none of this reached the view on foot until main.ts shook it with
 * `graze.shake`. The footfalls are `step` and `land` events (core/body/gait): every walker's,
 * read off its own legs.
 */
import { BEACON } from '../beacon/beacon';
import type { Vec3 } from '../math';
import type { Run } from '../run';

export interface FootShakeTuning {
	/** Aim offset (m) of a hit on a building right beside the pilot. */
	hit: number;
	/** Beyond this (m) a hit on a building is not felt. */
	hitRange: number;
	/** An impact-cannon shell's blast weighs this much more than a pulse round. */
	blastWeight: number;
	/** Aim offset (m) of a footfall close by. */
	heavy: number;
	/** Within this (m) a footfall is heavy. */
	heavyRange: number;
	/** Beyond this (m) a footfall is not felt. */
	stepRange: number;
	/** Scale under `prefers-reduced-motion`. */
	reducedMotion: number;
}

/**
 * Taste call (pacing): every value is a guess, not yet seen by David. The
 * collapse jolt is up to 3.9 m, a graze 0.25 to 2: a hit beside you is a
 * knock (1 m), a close footfall a lurch (2.2 m), and a far one a tremor.
 */
export const defaultFootShake: FootShakeTuning = {
	hit: 1,
	hitRange: 45,
	blastWeight: 1.5,
	heavy: 2.2,
	heavyRange: 12,
	stepRange: 90,
	reducedMotion: 0.25
};

/**
 * The Destroid Monster's feet (#927): 378 t coming down, felt blocks away
 * where a pod's step is not. Taste call (pacing): a guess, not yet seen by
 * David: a lurch (1.6 m) beside it, a tremor on a roof 300 m off (about 0.3 m).
 */
export const GIANT_STEP = { heavy: 1.6, range: 520 } as const;

/** The shake of the Destroid's footfall at `at`: falling off with the square of what is left of its range. */
export function giantShake(pilot: Vec3, at: Vec3): number {
	const d = dist(pilot, at);
	if (d >= GIANT_STEP.range) return 0;
	const left = 1 - d / GIANT_STEP.range;
	return GIANT_STEP.heavy * left * left;
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The shake of a building hit at `at`, felt by a pilot at `pilot`: linear fall to nothing at `hitRange`. */
export function hitShake(
	pilot: Vec3,
	at: Vec3,
	blast = false,
	tuning: FootShakeTuning = defaultFootShake
): number {
	const d = dist(pilot, at);
	if (d >= tuning.hitRange) return 0;
	return tuning.hit * (blast ? tuning.blastWeight : 1) * (1 - d / tuning.hitRange);
}

/**
 * The shake of a footfall at `at`: heavy within `heavyRange`, then falling off
 * with the square of what is left of the range (about 0.9 m at 40 m, 0.4 m at 60 m).
 */
export function footfallShake(
	pilot: Vec3,
	at: Vec3,
	tuning: FootShakeTuning = defaultFootShake
): number {
	const d = dist(pilot, at);
	if (d <= tuning.heavyRange) return tuning.heavy;
	if (d >= tuning.stepRange) return 0;
	const left = 1 - (d - tuning.heavyRange) / (tuning.stepRange - tuning.heavyRange);
	return tuning.heavy * left * left;
}

/**
 * A fall of more than three storeys landing (#1127): the knock of an
 * impact-cannon shell bursting at the pilot's feet, the closest hit there is.
 */
export function fallShake(tuning: FootShakeTuning = defaultFootShake): number {
	return tuning.hit * tuning.blastWeight;
}

/** One step's strongest shake for a pilot on foot, before the reduced-motion scale. */
export function footShakeOf(
	pilot: Vec3,
	events: {
		/** Where intruder rounds landed on the world. */
		hits: readonly Vec3[];
		/** Where impact-cannon shells burst. */
		blasts: readonly Vec3[];
		/** Where walkers' feet came down. */
		steps: readonly Vec3[];
		/** Where the Destroid's feet came down (#927). */
		giants?: readonly Vec3[];
	},
	tuning: FootShakeTuning = defaultFootShake
): number {
	let best = 0;
	for (const at of events.hits) best = Math.max(best, hitShake(pilot, at, false, tuning));
	for (const at of events.blasts) best = Math.max(best, hitShake(pilot, at, true, tuning));
	for (const at of events.steps) best = Math.max(best, footfallShake(pilot, at, tuning));
	for (const at of events.giants ?? []) best = Math.max(best, giantShake(pilot, at));
	return best;
}

/** `?footshake=off` is the kill switch; reduced motion scales it down. */
export function pickFootShake(
	search: string,
	reducedMotion: boolean,
	tuning: FootShakeTuning = defaultFootShake
): number {
	const raw = new URLSearchParams(search).get('footshake')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	if (raw === 'off' || raw === '0' || raw === 'false') return 0;
	return reducedMotion ? tuning.reducedMotion : 1;
}

/**
 * What the pilot's camera feels this step (#1498): `footShakeOf` and any
 * `extra` kicks (footfalls, a fall), but nothing while sat in a car (#810),
 * whatever landed beside it. The car's own bumps and crashes are not this.
 */
export function pilotGroundShake(
	driving: boolean,
	pilot: Vec3,
	events: Parameters<typeof footShakeOf>[1],
	extra: readonly number[] = []
): number {
	if (driving) return 0;
	return Math.max(footShakeOf(pilot, events), ...extra);
}

/**
 * The world's own jolts (#1628), the ones that reach the camera outside the
 * foot shake above: the Destroid strike's rounds landing (#927), an intruder's
 * boom as it goes down (#797), a building rumbling (#581) or coming down, and a
 * wave's rumble and breach (#447).
 */
export const WORLD_JOLTS = ['strike', 'down', 'rumble', 'collapse', 'wave'] as const;
export type WorldJolt = (typeof WORLD_JOLTS)[number];

/**
 * Which of them still rock a car (#1628): `true` at full size, `false` never,
 * `'near'` only within `CAR_NEAR` of the car (#1735). David (#1498): "lasers
 * hitting near the car shouldn't shake the ground"; then (#1735): "destroid
 * rounds can shake the driver in the car if the driver is nearby". Taste call
 * (pacing): an intruder's boom stays a guess, not yet seen by David; the
 * city's big moments (a building falling, a wave breaking in) still rock it.
 */
export const CAR_FEELS: Readonly<Record<WorldJolt, boolean | 'near'>> = {
	strike: 'near',
	down: false,
	rumble: true,
	collapse: true,
	wave: true
};

/**
 * How near a `'near'` jolt must land to rock a car (#1735), m: a Destroid
 * round's blast (`BEACON.blast`, 42 m), the reach at which it hurts what it
 * lands by. Full size at the car, falling linearly to nothing at the edge.
 */
export const CAR_NEAR = BEACON.blast;

/**
 * The jolt of `kind` the camera takes this step: `amp` out of a car (#810);
 * in one, `amp`, nothing, or for a `'near'` kind landing `at` a share of `amp`
 * falling to nothing `CAR_NEAR` from the car. It reads the drive off the run,
 * so a call site cannot hand it the wrong one or the wrong car.
 */
export function worldJolt(
	run: Pick<Run, 'drive'>,
	kind: WorldJolt,
	amp: number,
	at?: Vec3
): number {
	const car = run.drive;
	if (!car) return amp;
	const feels = CAR_FEELS[kind];
	if (feels !== 'near') return feels ? amp : 0;
	if (!at) return 0;
	const d = dist(car, at);
	return d >= CAR_NEAR ? 0 : amp * (1 - d / CAR_NEAR);
}
