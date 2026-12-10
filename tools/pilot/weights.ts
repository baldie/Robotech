/**
 * The skin weights of David's TRELLIS pilot (#649), engine-free.
 *
 * The model comes in named parts (helmet, pressure suit, sleeves, gauntlets,
 * trouser legs, greaves, boots...), so each part is bound to the joints it
 * belongs to rather than to whatever bone is nearest: a sleeve never follows
 * the chest's lean, a greave never follows the other leg.
 *
 * A limb part follows a chain (hips, thigh, shin, foot; chest, upper arm,
 * forearm, hand). Each joint of the chain is a plane through the joint,
 * square to the limb there; a point goes from the bone above to the bone
 * below as it crosses the plane, eased over `blend` metres either side, so
 * the suit creases at the knee and the elbow instead of tearing. The weights
 * telescope, so they always sum to one. Rigid kit (the helmet, the chest
 * console, the pack) follows one joint outright.
 *
 * Parts that lie over each other (the belt on the suit) share the same chain,
 * so they move together.
 */
import { add, dot, length, scale, smoothstep, sub, type Vec3 } from '../../src/core/math';
import type { PilotJoint } from './skeleton';

export interface ChainJoint {
	/** The bone the point goes to past this joint. */
	readonly bone: PilotJoint;
	/** The joint's place, in the pose the mesh is in (m). */
	readonly at: Vec3;
	/** Unit, along the chain: past the joint is the side it points to. */
	readonly normal: Vec3;
	/** Metres either side of the plane the weight eases over. */
	readonly blend: number;
}

/** A chain: the first bone, then each joint down it. */
export interface Chain {
	readonly root: PilotJoint;
	readonly joints: readonly ChainJoint[];
}

export type Weights = ReadonlyMap<PilotJoint, number>;

/** A point's weights along a chain: each bone's share, summing to one. */
export function chainWeights(chain: Chain, p: Vec3): Map<PilotJoint, number> {
	const out = new Map<PilotJoint, number>();
	let past = 1;
	let bone = chain.root;
	for (const j of chain.joints) {
		const s = dot(sub(p, j.at), j.normal);
		const sigma = smoothstep(-j.blend, j.blend, s);
		const here = past * (1 - sigma);
		if (here > 0) out.set(bone, (out.get(bone) ?? 0) + here);
		past *= sigma;
		bone = j.bone;
	}
	if (past > 0) out.set(bone, (out.get(bone) ?? 0) + past);
	return out;
}

/** `a` and `b` mixed: (1 - t) of a, t of b. */
export function mix(a: Weights, b: Weights, t: number): Map<PilotJoint, number> {
	const out = new Map<PilotJoint, number>();
	for (const [j, w] of a) out.set(j, (out.get(j) ?? 0) + w * (1 - t));
	for (const [j, w] of b) out.set(j, (out.get(j) ?? 0) + w * t);
	for (const [j, w] of out) if (w <= 0) out.delete(j);
	return out;
}

/**
 * The four largest weights as glTF wants them (joint indices into `order`,
 * weights summing to one), the rest dropped.
 */
export function topFour(
	weights: Weights,
	order: readonly PilotJoint[]
): { joints: [number, number, number, number]; weights: [number, number, number, number] } {
	const top = [...weights]
		.filter(([, w]) => w > 1e-4)
		.sort((a, b) => b[1] - a[1])
		.slice(0, 4);
	const total = top.reduce((s, [, w]) => s + w, 0);
	const joints: [number, number, number, number] = [0, 0, 0, 0];
	const ws: [number, number, number, number] = [0, 0, 0, 0];
	top.forEach(([j, w], k) => {
		const index = order.indexOf(j);
		if (index < 0) throw new Error(`weights: ${j} is not a joint`);
		joints[k] = index;
		ws[k] = w / total;
	});
	return { joints, weights: ws };
}

/** The unit direction from `a` to `b`. */
export function toward(a: Vec3, b: Vec3): Vec3 {
	const d = sub(b, a);
	return scale(d, 1 / length(d));
}

/** The unit mean of two directions. */
export function between2(a: Vec3, b: Vec3): Vec3 {
	const m = add(a, b);
	return scale(m, 1 / length(m));
}
