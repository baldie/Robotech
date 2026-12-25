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
	/**
	 * Its knee bends forward, as a man's does (#1836, the Torrak), not back as
	 * a pod's reverse-jointed one. Absent: back.
	 */
	readonly forward?: boolean;
	/**
	 * Rad: foot pitch in model space that levels the sole when the figure is
	 * modelled toes-down (#2158, the Male Power Armor). Absent: 0.
	 */
	readonly solePitch?: number;
	/**
	 * Metres: where the levelled sole sits in model space above y = 0 (#2158);
	 * `podPose` lowers the body and bends the knee so both soles meet the street.
	 * Absent: 0.
	 */
	readonly soleY?: number;
}

/** How a model's mesh is cut into its parts, and where its joints are. Metres, model space. */
export interface PodRig {
	/** Side A's leg (+x); side B's too, unless `legB`. */
	readonly leg: LegRig;
	/** Side B's leg (-x), where the figure does not stand mirrored (#663, the Glaug). */
	readonly legB?: LegRig;
	/** At or above this height, the body (the hip ball and its axle; the thigh turns inside the ball). */
	readonly hipCut: number;
	/** At or above this, under the hip: the thigh. */
	readonly kneeCut: number;
	/**
	 * Further forward than this, between the knee cut and the hip cut: the
	 * body (the guns under its front). Never under the knee cut, where only a
	 * leg reaches (#1154: the Glaug's left shin knob stands 2.06 m forward).
	 */
	readonly front: number;
	/** The foot: under `sole`, or forward of `toeZ` and under `toeY`. */
	readonly sole: number;
	readonly toeZ: number;
	readonly toeY: number;
	/**
	 * What stays with the body wherever it hangs (#663: the Glaug's arms, which
	 * hang beside its legs, and the pelvis between them). Boxes in model space.
	 */
	readonly keep?: readonly RigBox[];
	/**
	 * Bind each separate piece of the figure whole, by its centre (#663, the
	 * Glaug, built of separate pieces), rather than each vertex by where it sits.
	 * A piece is never torn across a cut, so a knee or a fin moves in one.
	 */
	readonly whole?: boolean;
}

/** A box in a model's own space. Metres. */
export interface RigBox {
	readonly x: readonly [number, number];
	readonly y: readonly [number, number];
	readonly z: readonly [number, number];
}

function inBox(b: RigBox, x: number, y: number, z: number): boolean {
	return x >= b.x[0] && x <= b.x[1] && y >= b.y[0] && y <= b.y[1] && z >= b.z[0] && z <= b.z[1];
}

/** Side `side`'s leg: A (0, +x) or B (1, -x). */
export function legOf(rig: PodRig, side: 0 | 1): LegRig {
	return side === 1 && rig.legB ? rig.legB : rig.leg;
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
	hipCut: 7.45,
	kneeCut: 6.45,
	front: 1.5,
	sole: 1.45,
	toeZ: 0.6,
	toeY: 2.7
};

/**
 * The Glaug's legs (#663), read off #436's figure (16.55 m to its head): the
 * thigh a block hung under the rear of the hull, its top 10.2 m up; the knee
 * a pair of discs 6.2 m up and 2.8 m back; the shank a long wedge down and
 * forward to the ankle at the top of the foot, 2.4 m up. The figure is not
 * mirrored: its pelvis sits 0.7 m to its left (-x) of the hull's centre line,
 * and its left foot stands lower and further forward, so each side has its
 * own joints. Its arms hang beside its legs, from the shoulders down to the
 * gun hands forward of its knees, so the figure is cut piece by piece
 * (`whole`), and the arms and the pelvis are kept with the body (`keep`).
 */
export const GLAUG_RIG: PodRig = {
	leg: {
		hip: { y: 10.2, z: -2.6 },
		knee: { y: 6.2, z: -2.8 },
		ankle: { y: 2.4, z: -0.2 }
	},
	legB: {
		hip: { y: 10.05, z: -2.55 },
		knee: { y: 6.05, z: -2.65 },
		ankle: { y: 2.05, z: 0.2 }
	},
	hipCut: 10,
	kneeCut: 7.3,
	front: 2,
	sole: 2.6,
	// No toe above the sole: the hooks over its toes sit under `sole`.
	toeZ: Infinity,
	toeY: 0,
	keep: [
		// The arms: shoulder, elbow, forearm and gun hand, all forward of the knees.
		{ x: [0.8, 6], y: [5, 11], z: [-1.2, 8] },
		{ x: [-6, -0.8], y: [5, 11], z: [-1.2, 8] },
		// The pelvis and the nozzles under the hull, between the thighs.
		{ x: [-1.95, 0.6], y: [8, 10], z: [-4, 3] }
	],
	whole: true
};

/**
 * Miriya's Queadluun-Rau (#1289), read off her baked figure (18.67 m to her
 * crest, kit `queadluun`, its own frame: soles at 0, front +z). Each leg is a
 * hip ball under the body, a striped knee sphere only a metre and a half
 * below it (SD proportions), and one long shin-and-boot block down to the
 * foot. She is not mirrored: her left leg (-x) stands a little lower and
 * further forward, so each side has its own joints. Her forearms hang beside
 * her knees, reaching forward, so she is cut piece by piece (`whole`) and the
 * arms are kept with the body (`keep`), as the Glaug's are.
 */
export const MIRIYA_RIG: PodRig = {
	leg: {
		hip: { y: 7.55, z: 0.3 },
		knee: { y: 6.1, z: -0.1 },
		ankle: { y: 2.1, z: -0.3 }
	},
	legB: {
		hip: { y: 7.4, z: 0.65 },
		knee: { y: 5.95, z: 0.5 },
		ankle: { y: 1.8, z: 0 }
	},
	// The hip balls (centres 7.4 to 7.5 m up) stay with the body: the thigh turns inside.
	hipCut: 7,
	// The knee spheres (centres near 6 m) are the thigh's.
	kneeCut: 5.6,
	front: 2,
	// Her boots, centres a metre or so up; the shin blocks' are over 4 m.
	sole: 2,
	toeZ: Infinity,
	toeY: 0,
	keep: [
		// Her forearms, wrists, hands and tri-barrel guns (Canon.md), forward of her knees.
		{ x: [2.8, 6.5], y: [4.4, 11], z: [1, 7] },
		{ x: [-6.5, -0.4], y: [4.4, 11], z: [1, 7] }
	],
	whole: true
};

/**
 * The Male Power Armor (#2047), read off its baked figure (16.4 m, kit
 * `sd_macross`, soles at 0, front +z). Each leg is one long piece from the
 * hip joint (a grey drum 7.3 m up) down into the foot, ringed at the knee
 * 3.7 m up, over a foot block whose heel tops out at 2.1 m; its knees bend
 * forward, as a man's (`forward`). Its right leg (+x) stands a little
 * further forward. Its left arm (-x) hangs outside its leg, the gun in its
 * hand held forward at its hip, and both hands reach forward of its knees:
 * the arm and gun kept with the body (`keep`), the hands by `front`. Cut by
 * vertex, not piece: each leg is one piece from the hip to the foot.
 */
export const BATTLESUIT_RIG: PodRig = {
	leg: {
		hip: { y: 7.3, z: 0.5 },
		knee: { y: 3.7, z: 0.7 },
		ankle: { y: 2.1, z: 0.5 },
		forward: true,
		solePitch: -0.253,
		soleY: 0.77
	},
	legB: {
		hip: { y: 7.25, z: 0.25 },
		knee: { y: 3.7, z: 0.4 },
		ankle: { y: 2.1, z: 0.2 },
		forward: true,
		solePitch: -0.297,
		soleY: 0.67
	},
	// The hip drums (6.7 to 7.8 m up) and the arms' lowest reach (6.5 m) stay with the body.
	hipCut: 6.6,
	kneeCut: 3.7,
	// The hands and the gun, 3.3 m forward and more; the legs reach 2.6 m.
	front: 3,
	// Over the heel blocks' tops (2.03 and 2.12 m): the foot.
	sole: 2.15,
	toeZ: Infinity,
	toeY: 0,
	keep: [
		// The left forearm, hand and gun, outside the left leg (|x| up to 3.0).
		{ x: [-8, -3.5], y: [3.5, 12], z: [-4, 8] }
	]
};

/**
 * The Torrak siege walker (#1836), read off its baked figure (18.67 m to its
 * antennae, kit `torrak`, soles at 0, front +z). One mesh, no rig: each leg
 * a thigh from the ribbed hip axle 8.2 m up, a knee bent a little forward at
 * 5.25 m, a shank down to the ankle over the long foot, 1.75 m up. Its knees
 * bend forward, as a man's (`forward`). Its arms hang beside its legs down to
 * the hands at about 3.3 m, outside them (|x| over 5.5), and the hip axle runs
 * between the thighs: both kept with the body.
 */
export const TORRAK_RIG: PodRig = {
	leg: {
		hip: { y: 8.17, z: -0.47 },
		knee: { y: 5.25, z: 0.58 },
		ankle: { y: 1.75, z: 0.12 },
		forward: true
	},
	hipCut: 8.4,
	kneeCut: 5.37,
	front: 3.5,
	sole: 1.63,
	toeZ: Infinity,
	toeY: 0,
	keep: [
		// The arms and hands, outside the legs.
		{ x: [5.48, 9.4], y: [2.8, 14], z: [-5.9, 5.9] },
		{ x: [-9.4, -5.48], y: [2.8, 14], z: [-5.9, 5.9] },
		// The hip axle between the thighs.
		{ x: [-2.2, 2.2], y: [5.37, 8.4], z: [-4.7, 4.7] }
	]
};

/**
 * The Torrak's walk (#1836): the heaviest walker, a plod. Its legs stand
 * near straight and are short for the pods' 9 m step, so it walks low, knees
 * bent (`sink`), each foot holds the street for under a third of a cycle and
 * a planted foot never runs out of leg; its feet barely leave the street and
 * it hardly bobs or sways. Guesses (pacing, silhouettes), not yet seen by David.
 */
export const TORRAK_WALK: PodWalk = {
	duty: 0.3,
	lift: 0.9,
	toe: 0.2,
	sink: 0.8,
	bob: 0.25,
	sway: 0.03,
	idle: 2,
	tuck: { y: 1, z: 0.6 },
	back: 0.3
};

/**
 * Miriya's walk (#1289): an armour stalking on short SD legs, not a pod
 * bounding. Her feet lift a little clear, she hardly bobs, and in the air her
 * boots tuck up and forward under her. Guesses (pacing, silhouettes), not yet
 * seen by David.
 */
export const MIRIYA_WALK: PodWalk = {
	duty: 0.4,
	lift: 1.2,
	toe: 0.3,
	sink: 0.2,
	bob: 0.3,
	sway: 0.04,
	idle: 2,
	tuck: { y: 1.2, z: 0.9 },
	back: 0.5
};

/** The parts, as bone indices: the body, then each side's thigh, shank and foot. */
export const BONES = ['body', 'thighA', 'shankA', 'footA', 'thighB', 'shankB', 'footB'] as const;

/**
 * Which part a vertex at (x, y, z) belongs to (an index into BONES). Side A is
 * +x, side B -x in the model's own space. Under the hip cut, the body is only
 * what the rig names: its `keep` boxes and, above the knee cut, its `front`
 * (#1154: the body once also took a centre-line band and anything forward
 * under the knee, which caught a Glaug shin knob and the Regult's left knee,
 * so they floated off the leg as it stepped).
 */
export function boneOf(rig: PodRig, x: number, y: number, z: number): number {
	if (y >= rig.hipCut) return 0;
	if (rig.keep?.some((b) => inBox(b, x, y, z))) return 0;
	const side = x > 0 ? 1 : 4;
	if (y < rig.sole || (z > rig.toeZ && y < rig.toeY)) return side + 2;
	if (y < rig.kneeCut) return side + 1;
	return z > rig.front ? 0 : side;
}

/**
 * Each vertex's part (an index into BONES), for a mesh's `positions` (x, y, z
 * a vertex) and its triangles' `indices`. By where each vertex sits; or, with
 * `rig.whole`, by the centre of its piece's box, a piece being the triangles
 * joined at a shared corner (shared by place: a flat-shaded mesh splits its
 * vertices by face).
 */
export function bonesOf(
	rig: PodRig,
	positions: ArrayLike<number>,
	indices: ArrayLike<number> | null
): Uint8Array {
	const n = Math.floor(positions.length / 3);
	const out = new Uint8Array(n);
	if (!rig.whole || !indices) {
		for (let i = 0; i < n; i++)
			out[i] = boneOf(rig, positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);
		return out;
	}
	// One id per place (to the millimetre), then pieces by union-find over triangles.
	const place = new Map<string, number>();
	const at = new Int32Array(n);
	for (let i = 0; i < n; i++) {
		const [x, y, z] = [0, 1, 2].map((k) => Math.round(positions[i * 3 + k]! * 1000));
		const key = `${x},${y},${z}`;
		let id = place.get(key);
		if (id === undefined) place.set(key, (id = place.size));
		at[i] = id;
	}
	const up = Int32Array.from({ length: place.size }, (_, i) => i);
	const root = (i: number): number => {
		while (up[i] !== i) i = up[i] = up[up[i]!]!;
		return i;
	};
	for (let t = 0; t + 2 < indices.length; t += 3) {
		const a = root(at[indices[t]!]!);
		up[root(at[indices[t + 1]!]!)] = a;
		up[root(at[indices[t + 2]!]!)] = root(a);
	}
	// Each piece's box, then its part by the box's centre.
	const box = new Map<number, Float64Array>();
	for (let i = 0; i < n; i++) {
		const r = root(at[i]!);
		let b = box.get(r);
		if (!b)
			box.set(
				r,
				(b = Float64Array.of(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity))
			);
		for (let k = 0; k < 3; k++) {
			b[k] = Math.min(b[k]!, positions[i * 3 + k]!);
			b[k + 3] = Math.max(b[k + 3]!, positions[i * 3 + k]!);
		}
	}
	const part = new Map<number, number>();
	for (const [r, b] of box)
		part.set(r, boneOf(rig, (b[0]! + b[3]!) / 2, (b[1]! + b[4]!) / 2, (b[2]! + b[5]!) / 2));
	for (let i = 0; i < n; i++) out[i] = part.get(root(at[i]!))!;
	return out;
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
	/**
	 * Its stance centred this far behind where its feet stand at rest, metres
	 * (#663): legs that stand near straight reach further back than forward.
	 */
	readonly back: number;
}

export const POD_WALK: PodWalk = {
	duty: 0.36,
	lift: 2.2,
	toe: 0.35,
	sink: 0.5,
	bob: 0.7,
	sway: 0.04,
	idle: 4,
	tuck: { y: 1.6, z: 1.2 },
	back: 0
};

/**
 * The Glaug's walk (#663): the officer's pod on the Regult's legs (Canon.md),
 * heavier on its feet: it lifts its feet barely clear and hardly bobs, so it
 * plods where the Regult bounds. Its legs stand near straight, too short for
 * the Regult's long stance: each foot holds the street for 30% of a cycle,
 * and its stance is centred 2 m behind where its feet stand at rest, so it
 * leans into its stride and a planted foot never runs out of leg. Guesses
 * (pacing, silhouettes), not yet seen by David.
 */
export const GLAUG_WALK: PodWalk = {
	duty: 0.3,
	lift: 1,
	toe: 0.25,
	sink: 0.3,
	bob: 0.3,
	sway: 0.05,
	idle: 4,
	tuck: { y: 1.4, z: 1 },
	back: 2
};

/**
 * `?podwalk=off` (a kill switch): null, the pods float on their old bob.
 * Anything else: POD_WALK, and each model with its own walk walks on that.
 */
export function pickPodWalk(search: string): PodWalk | null {
	const raw = new URLSearchParams(search).get('podwalk')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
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
 * Both are centred `back` behind its rest place, so it never jumps between them (#2691).
 */
export function footAt(phase: number, step: number, walk: PodWalk, out: FootAt): FootAt {
	const reach = walk.duty * step;
	if (phase < walk.duty) {
		out.dy = 0;
		out.dz = reach - phase * 2 * step - walk.back;
		out.pitch = 0;
		return out;
	}
	const u = (phase - walk.duty) / (1 - walk.duty);
	const up = Math.sin(Math.PI * u);
	out.dy = walk.lift * up;
	out.dz = -reach + 2 * reach * (0.5 - 0.5 * Math.cos(Math.PI * u)) - walk.back;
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
 * back (reverse-jointed), or forward with `leg.forward`, the foot at `pitch`; writes thigh, shank and foot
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
	const thighAt = leg.forward ? toward - open : toward + open;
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

/** How far forward `leg`, straight, puts its ankle at height `y`, model space. */
function reachAt({ hip, knee, ankle }: LegRig, y: number): number {
	const long =
		Math.hypot(knee.y - hip.y, knee.z - hip.z) +
		Math.hypot(ankle.y - knee.y, ankle.z - knee.z) -
		1e-3;
	return hip.z + Math.sqrt(Math.max(0, long * long - (y - hip.y) ** 2));
}

/**
 * What its mien asks of its legs (#1394, core/foes/mien): a squat (metres its
 * body sinks, feet planted), side A's foot prodding out and up (0-1), and a
 * lamed leg it limps on.
 */
export interface LegMien {
	readonly crouch: number;
	readonly prod: number;
	readonly limp: 0 | 1 | null;
	/** A foot up to stomp (#3017, core/foes/footStompPose), its body dropping into the blow. */
	readonly stomp?: {
		readonly side: 0 | 1;
		readonly up: number;
		readonly out: number;
		readonly crouch: number;
	} | null;
}

/**
 * How a limp and a prod look (#1394). Taste calls (silhouettes): guesses, not
 * yet seen by David. The lamed foot lifts `lift` of its swing (it drags) with
 * its toe trailing; the body dips `dip` metres and rolls `roll` rad onto it
 * while it bears weight. A prod carries side A's foot `reach` forward and `up`
 * metres over its stance, toes dipped `toe` rad.
 */
export const LIMP = { lift: 0.3, toe: -0.2, dip: 0.7, roll: 0.07 } as const;
export const PROD = { reach: 3.2, up: 1.6, toe: 0.35 } as const;

/**
 * How far off the street (m, its soles at rest) a walker's legs are fully
 * tucked (#2049), as a share of its tuck's height: under it the tuck eases in
 * (smoothstep), so its soles leave the street with its body and land with it,
 * never pulled up while its body is still down. Taste call (silhouettes): a
 * guess, not yet seen by David.
 */
export const TUCK_CLEAR = 2;

/** 0-1: how much of its tuck shows with its soles `clear` m off the street (#2049). */
export function tuckWeight(clear: number, walk: PodWalk): number {
	const t = Math.min(1, Math.max(0, clear / (TUCK_CLEAR * walk.tuck.y)));
	return t * t * (3 - 2 * t);
}

/**
 * The pose of a pod with legs `rig`, walking as `walk`, at `stride` metres
 * walked and `speed` m/s on the ground, `step` metres a footfall. Not on its
 * feet (`walker.grounded` false): its body level and its legs tucked, eased in
 * by `clear` (#2049), how far its soles at rest are off the street. With
 * `mien` (#1394): its squat, its prod and its limp. Writes into `out` and returns it.
 */
export function podPose(
	rig: PodRig,
	walk: PodWalk,
	grounded: boolean,
	stride: number,
	speed: number,
	step: number,
	out: PodPose,
	mien: LegMien | null = null,
	clear = Infinity
): PodPose {
	if (!grounded) {
		out.lift = 0;
		out.roll = 0;
		const k = tuckWeight(clear, walk);
		for (const side of [0, 1] as const) {
			const leg = legOf(rig, side);
			solveLeg(
				leg,
				leg.ankle.y + k * walk.tuck.y,
				leg.ankle.z + k * walk.tuck.z,
				0,
				out.turns,
				side * 3
			);
		}
		return out;
	}
	const w = gaitWeight(speed, walk);
	// When a figure's levelled soles sit above y = 0 (#2158), lower the body so the higher sole meets the street.
	const baseLift = -Math.max(legOf(rig, 0).soleY ?? 0, legOf(rig, 1).soleY ?? 0);
	// The body: lowest a little after each landing (mid-stance), highest in the float.
	const p = stride / step - Math.floor(stride / step);
	const rise = 0.5 - 0.5 * Math.cos(2 * Math.PI * (p - walk.duty));
	out.lift = baseLift + w * (-walk.sink + walk.bob * rise);
	out.roll = w * walk.sway * Math.cos((Math.PI * stride) / step);
	const limp = mien?.limp ?? null;
	if (limp !== null) {
		// Onto the lamed leg while it bears weight: the body dips and rolls toward it.
		const p = legPhase(stride, step, limp);
		const bear = p < walk.duty ? Math.sin((Math.PI * p) / walk.duty) : 0;
		out.lift -= w * LIMP.dip * bear;
		out.roll += w * LIMP.roll * bear * (limp === 0 ? -1 : 1);
	}
	const stomp = mien?.stomp ?? null;
	if (mien) out.lift -= mien.crouch + (stomp?.crouch ?? 0);
	// A prod, standing (its gait eased out).
	const prod = mien ? mien.prod * (1 - w) : 0;
	for (let s = 0; s < 2; s++) {
		const side = s as 0 | 1;
		const leg = legOf(rig, side);
		footAt(legPhase(stride, step, side), step, walk, foot);
		if (side === limp) {
			foot.dy *= LIMP.lift;
			if (foot.dy > 0) foot.pitch = LIMP.toe;
		}
		const tap = side === 0 ? prod : 0;
		// The foot it stomps with, up and out over the street.
		const up = stomp?.side === side ? stomp.up : 0;
		const ahead = stomp?.side === side ? stomp.out : 0;
		const soleY = leg.soleY ?? 0;
		const solePitch = leg.solePitch ?? 0;
		// The street is fixed; the body moved by `lift`, so the target moves against it.
		const y = leg.ankle.y + w * foot.dy + tap * PROD.up + up - (out.lift + soleY);
		const z = leg.ankle.z + w * foot.dz + tap * PROD.reach + ahead;
		solveLeg(
			leg,
			y,
			// It stomps as far out as its leg reaches, never short of the street (#3019).
			ahead > 0 ? Math.min(z, reachAt(leg, y)) : z,
			solePitch + w * foot.pitch + tap * PROD.toe,
			out.turns,
			side * 3
		);
	}
	return out;
}

/** A body's turn on its hips (#805, #1394): its rotation, where it sits, and that rotation undone. */
export interface BodyFrame {
	readonly turn: Quat4;
	readonly at: { readonly x: number; readonly y: number; readonly z: number };
	readonly undo: Quat4;
}

/** A quaternion, x y z w. */
export interface Quat4 {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly w: number;
}

function hamilton(a: Quat4, b: Quat4): Quat4 {
	return {
		x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
		y: a.w * b.y + a.y * b.w + a.z * b.x - a.x * b.z,
		z: a.w * b.z + a.z * b.w + a.x * b.y - a.y * b.x,
		w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
	};
}

function spin(q: Quat4, v: { x: number; y: number; z: number }) {
	const tx = 2 * (q.y * v.z - q.z * v.y);
	const ty = 2 * (q.z * v.x - q.x * v.z);
	const tz = 2 * (q.x * v.y - q.y * v.x);
	return {
		x: v.x + q.w * tx + q.y * tz - q.z * ty,
		y: v.y + q.w * ty + q.z * tx - q.x * tz,
		z: v.z + q.w * tz + q.x * ty - q.y * tx
	};
}

/**
 * Its body turned `gaze` rad about the vertical (#805; positive toward its
 * +x) and tilted `pitch` rad nose up (#1394), both about `pivot` (between its
 * hips). Roll about local forward first (#2116), then pitch and yaw.
 */
export function bodyFrame(gaze: number, pitch: number, pivot: YZ, roll = 0): BodyFrame {
	const yaw = { x: 0, y: Math.sin(gaze / 2), z: 0, w: Math.cos(gaze / 2) };
	// A turn about x by t takes +z toward -y: nose up is about x by -pitch.
	const tilt = { x: Math.sin(-pitch / 2), y: 0, z: 0, w: Math.cos(-pitch / 2) };
	const aim = hamilton(yaw, tilt);
	const turn = roll
		? hamilton(aim, { x: 0, y: 0, z: Math.sin(roll / 2), w: Math.cos(roll / 2) })
		: aim;
	const p = { x: 0, y: pivot.y, z: pivot.z };
	const r = spin(turn, p);
	return {
		turn,
		at: { x: p.x - r.x, y: p.y - r.y, z: p.z - r.z },
		undo: { x: -turn.x, y: -turn.y, z: -turn.z, w: turn.w }
	};
}

/**
 * A thigh under a turned body (`frame`): where it sits in the body's own
 * space, and its rotation there, so its hip stays at `hip` and it turns `t`
 * about x as it would with no turn (the feet stay planted).
 */
export function thighUnder(
	frame: BodyFrame,
	hip: YZ,
	t: number
): { at: { x: number; y: number; z: number }; turn: Quat4 } {
	const at = spin(frame.undo, { x: -frame.at.x, y: hip.y - frame.at.y, z: hip.z - frame.at.z });
	const own = { x: Math.sin(t / 2), y: 0, z: 0, w: Math.cos(t / 2) };
	return { at, turn: hamilton(frame.undo, own) };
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
	// Walking backwards (#1150) its stride runs down: it has still to lose that ground.
	return walker.stride - (walker.reverse ? -1 : 1) * (1 - alpha) * ground;
}

/** A position, for `strideAt`. */
interface YZ3 {
	readonly x: number;
	readonly z: number;
}
