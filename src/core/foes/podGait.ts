/**
 * A battle pod's walk (#653): its legs, driven by the ground it covers.
 *
 * The Regult (Canon.md) walks on two reverse-jointed legs. #436's SD figure is
 * one mesh with no skeleton, so render/podRig cuts it into a body and, each
 * side, a thigh (hip to the backward knee), a shank (knee to ankle) and a foot,
 * by where each vertex sits (`boneOf`), and turns those parts about their
 * joints in the pod's own fore-and-aft plane. This file is the maths, engine-free.
 *
 * - **Phase from distance, never time.** A walker's `stride` counts metres on
 *   its feet (guide/roam, mind/regult). One footfall every `step` metres
 *   (core/foes/pods GAIT), the left and the right half a cycle apart, so a
 *   foot lands on exactly the frame the footstep sounds (`stepped`).
 * - **No sliding.** A planted foot moves back under the body one metre for
 *   every metre walked: it stays where it landed while the pod passes over it.
 * - **A run, ostrich-style.** A 9 m step is longer than the legs reach while
 *   both feet are down, so each foot holds the ground for `duty` of the cycle
 *   (under half) and the pod floats between footfalls; its body sinks onto
 *   each landing and rises in the float.
 * - **Idle.** Under `idle` m/s it eases into its stance: both feet planted
 *   level under it, the body settled.
 *
 * Cost (several pods on a phone): a few trig calls a leg per pod per frame,
 * written into the caller's pose; no allocation.
 */
import type { Walker } from '../guide/lead';

/** A point in a pod's fore-and-aft plane: up, and forward (+z is its front). */
export interface YZ {
	readonly y: number;
	readonly z: number;
}

/** One leg's joints in the model's own space, soles at y = 0 (both legs alike, mirrored in x). */
export interface LegRig {
	readonly hip: YZ;
	readonly knee: YZ;
	readonly ankle: YZ;
}

/** How a model's mesh is cut into its parts, and where its joints are. Metres, model space. */
export interface PodRig {
	readonly leg: LegRig;
	/** Closer to the centre line than this (|x|), it is the body. */
	readonly core: number;
	/** At or above this height, the body (the hip ball and its axle; the thigh turns inside the ball). */
	readonly hipCut: number;
	/** At or above this, under the hip: the thigh. */
	readonly kneeCut: number;
	/** Further forward than this above the foot: the body (the guns under its front). */
	readonly front: number;
	/** The foot: under `sole`, or forward of `toeZ` and under `toeY`. */
	readonly sole: number;
	readonly toeZ: number;
	readonly toeY: number;
}

/**
 * The Regult's legs, read off #436's figure (18.67 m to its launchers): the
 * hip ball 8.2 m up, the knee bent back to 1.7 m behind it, the ankle at the
 * top of the foot block, 1.9 m up and a little forward.
 */
export const REGULT_RIG: PodRig = {
	leg: {
		hip: { y: 8.2, z: 0 },
		knee: { y: 6.5, z: -1.7 },
		ankle: { y: 1.9, z: 0.5 }
	},
	core: 0.8,
	hipCut: 7.45,
	kneeCut: 6.45,
	front: 1.5,
	sole: 1.45,
	toeZ: 0.6,
	toeY: 2.7
};

/** The parts, as bone indices: the body, then each side's thigh, shank and foot. */
export const BONES = ['body', 'thighA', 'shankA', 'footA', 'thighB', 'shankB', 'footB'] as const;

/**
 * Which part a vertex at (x, y, z) belongs to (an index into BONES). Side A is
 * +x, side B -x in the model's own space.
 */
export function boneOf(rig: PodRig, x: number, y: number, z: number): number {
	const ax = Math.abs(x);
	if (ax < rig.core || y >= rig.hipCut) return 0;
	const side = x > 0 ? 1 : 4;
	if (y < rig.sole || (z > rig.toeZ && y < rig.toeY)) return side + 2;
	if (z > rig.front) return 0;
	if (y >= rig.kneeCut) return side;
	return side + 1;
}

/** How a pod walks (#653). Taste calls (pacing, silhouettes): guesses, not yet seen by David. */
export interface PodWalk {
	/** The share of a cycle each foot holds the ground; under 0.5, a float between footfalls. */
	readonly duty: number;
	/** A swinging foot's top height over the street, metres. */
	readonly lift: number;
	/** Its toes dip this much at the top of a swing, radians. */
	readonly toe: number;
	/** Walking, the body rides this much lower than standing, metres. */
	readonly sink: number;
	/** ...and rises this much from a landing to the float, metres. */
	readonly bob: number;
	/** It rocks this far toward the planted foot, radians. */
	readonly sway: number;
	/** Under this ground speed (m/s) it eases into its stance; at it and over, the full gait. */
	readonly idle: number;
	/** In a jump or a drop: its feet tucked this far up and forward, metres. */
	readonly tuck: YZ;
}

export const POD_WALK: PodWalk = {
	duty: 0.36,
	lift: 2.2,
	toe: 0.35,
	sink: 0.5,
	bob: 0.7,
	sway: 0.04,
	idle: 4,
	tuck: { y: 1.6, z: 1.2 }
};

/** `?podwalk=off` (a kill switch): null, the pods float on their old bob. Anything else: POD_WALK. */
export function pickPodWalk(search: string): PodWalk | null {
	const raw = new URLSearchParams(search).get('podwalk')?.trim().toLowerCase();
	return raw === 'off' || raw === '0' || raw === 'false' ? null : POD_WALK;
}

/**
 * A pod's pose this frame: its body's lift (m) and roll (rad), and each leg's
 * turns about its joints (rad, positive tips the part's lower end forward):
 * `[thighA, shankA, footA, thighB, shankB, footB]`, each relative to its parent part.
 */
export interface PodPose {
	lift: number;
	roll: number;
	readonly turns: number[];
}

export function createPodPose(): PodPose {
	return { lift: 0, roll: 0, turns: [0, 0, 0, 0, 0, 0] };
}

/** A foot's place this frame, relative to its rest place under the pod: up, forward, and its pitch. */
export interface FootAt {
	dy: number;
	dz: number;
	pitch: number;
}

/**
 * Where a foot is at `phase` (0-1 of its cycle; 0 the moment it lands), for
 * a cycle of two `step`s. Planted (phase under `duty`) it moves back one
 * metre per metre walked; swinging it rises and comes forward to land again.
 */
export function footAt(phase: number, step: number, walk: PodWalk, out: FootAt): FootAt {
	const reach = walk.duty * step;
	if (phase < walk.duty) {
		out.dy = 0;
		out.dz = reach - phase * 2 * step;
		out.pitch = 0;
		return out;
	}
	const u = (phase - walk.duty) / (1 - walk.duty);
	const up = Math.sin(Math.PI * u);
	out.dy = walk.lift * up;
	out.dz = -reach + 2 * reach * (0.5 - 0.5 * Math.cos(Math.PI * u));
	out.pitch = walk.toe * up;
	return out;
}

/** 0-1: how much of its gait shows at `speed` m/s (smoothstep up to `idle`). */
export function gaitWeight(speed: number, walk: PodWalk): number {
	const t = Math.min(1, Math.max(0, speed / walk.idle));
	return t * t * (3 - 2 * t);
}

/** The phase (0-1) of side A's foot (`side` 0) or side B's (1), `stride` metres walked. */
export function legPhase(stride: number, step: number, side: 0 | 1): number {
	const c = stride / (2 * step) + side * 0.5;
	return c - Math.floor(c);
}

const foot: FootAt = { dy: 0, dz: 0, pitch: 0 };

function wrap(a: number): number {
	return a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
}

/**
 * Turns one leg so its ankle reaches (`y`, `z`) in model space, the knee bent
 * back (reverse-jointed), the foot at `pitch`; writes thigh, shank and foot
 * turns into `out` from `at`. Out of reach, the leg straightens toward it.
 */
export function solveLeg(
	leg: LegRig,
	y: number,
	z: number,
	pitch: number,
	out: number[],
	at: number
): void {
	const { hip, knee, ankle } = leg;
	const l1 = Math.hypot(knee.y - hip.y, knee.z - hip.z);
	const l2 = Math.hypot(ankle.y - knee.y, ankle.z - knee.z);
	const dy = y - hip.y;
	const dz = z - hip.z;
	const r = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, Math.hypot(dy, dz)));
	// Angles as atan2(z, y): a turn about x by t adds t.
	const toward = Math.atan2(dz, dy);
	const open = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + r * r - l2 * l2) / (2 * l1 * r))));
	const thighAt = toward + open;
	const ky = hip.y + l1 * Math.cos(thighAt);
	const kz = hip.z + l1 * Math.sin(thighAt);
	// The ankle on the reach circle, toward the target.
	const ay = hip.y + r * Math.cos(toward);
	const az = hip.z + r * Math.sin(toward);
	const shankAt = Math.atan2(az - kz, ay - ky);
	const thigh = wrap(thighAt - Math.atan2(knee.z - hip.z, knee.y - hip.y));
	const shank = wrap(shankAt - Math.atan2(ankle.z - knee.z, ankle.y - knee.y));
	out[at] = thigh;
	out[at + 1] = wrap(shank - thigh);
	out[at + 2] = wrap(pitch - shank);
}

/**
 * The pose of a pod with legs `rig`, walking as `walk`, at `stride` metres
 * walked and `speed` m/s on the ground, `step` metres a footfall. Not on its
 * feet (`walker.grounded` false): its legs tucked, its body level. Writes
 * into `out` and returns it.
 */
export function podPose(
	rig: PodRig,
	walk: PodWalk,
	grounded: boolean,
	stride: number,
	speed: number,
	step: number,
	out: PodPose
): PodPose {
	const { leg } = rig;
	if (!grounded) {
		out.lift = 0;
		out.roll = 0;
		for (let side = 0; side < 2; side++)
			solveLeg(leg, leg.ankle.y + walk.tuck.y, leg.ankle.z + walk.tuck.z, 0, out.turns, side * 3);
		return out;
	}
	const w = gaitWeight(speed, walk);
	// The body: lowest a little after each landing (mid-stance), highest in the float.
	const p = stride / step - Math.floor(stride / step);
	const rise = 0.5 - 0.5 * Math.cos(2 * Math.PI * (p - walk.duty));
	out.lift = w * (-walk.sink + walk.bob * rise);
	out.roll = w * walk.sway * Math.cos((Math.PI * stride) / step);
	for (let s = 0; s < 2; s++) {
		const side = s as 0 | 1;
		footAt(legPhase(stride, step, side), step, walk, foot);
		// The street is fixed; the body moved by `lift`, so the target moves against it.
		solveLeg(
			leg,
			leg.ankle.y + w * foot.dy - out.lift,
			leg.ankle.z + w * foot.dz,
			w * foot.pitch,
			out.turns,
			side * 3
		);
	}
	return out;
}

/** Where a leg's ankle is, model space, with its thigh and shank turned by `thigh`, `shank` (forward kinematics). */
export function ankleOf(leg: LegRig, thigh: number, shank: number): YZ {
	const { hip, knee, ankle } = leg;
	const k = turn(knee, hip, thigh);
	const a0 = turn(ankle, hip, thigh);
	return turn(a0, k, shank);
}

function turn(p: YZ, about: YZ, t: number): YZ {
	const y = p.y - about.y;
	const z = p.z - about.z;
	return {
		y: about.y + y * Math.cos(t) - z * Math.sin(t),
		z: about.z + y * Math.sin(t) + z * Math.cos(t)
	};
}

/** A walker's stride as drawn `alpha` of the way through a step: back by the ground it has still to cover. */
export function strideAt(walker: Walker, before: YZ3, now: YZ3, alpha: number): number {
	if (!walker.grounded) return walker.stride;
	const ground = Math.hypot(now.x - before.x, now.z - before.z);
	return walker.stride - (1 - alpha) * ground;
}

/** A position, for `strideAt`. */
interface YZ3 {
	readonly x: number;
	readonly z: number;
}
