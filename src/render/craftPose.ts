/**
 * Whether the craft holds a pose (#795): its parts' places under the flight
 * pivot and whether each shows, compared frame to frame. While nothing moves
 * against the pivot (flying straight, parked, standing, the pilot out), what
 * the parts draw can be baked once and drawn in a few calls (the sun's shadow
 * stand-in, lighting/standIn.ts; the craft's snapshot, craftSnapshot.ts); the
 * moment anything moves (a transformation, the gear, the canopy, a part shown
 * or hidden) they draw live again, until the pose holds.
 *
 * A place is composed from the local transforms between the part and the
 * pivot, never from world matrices, so the pivot flying about leaves it
 * exactly as it was: compared bit for bit.
 */
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Node } from '@babylonjs/core/node';
import type { Scene } from '@babylonjs/core/scene';

const scratch = { r: new Quaternion(), local: new Matrix(), s: new Vector3() };

/**
 * `node`'s place under `root`, composed from the local transforms between;
 * false if one of them is not a plain position, rotation and scaling.
 */
export function placeUnder(node: Node, root: Node, out: Matrix): boolean {
	out.copyFrom(Matrix.IdentityReadOnly);
	let n: Node | null = node;
	while (n && n !== root) {
		const t = n as TransformNode;
		if (!t.position || !t.scaling) return false;
		if (t.billboardMode || t.infiniteDistance || !t.getPivotMatrix().isIdentity()) return false;
		const q = t.rotationQuaternion ?? Quaternion.FromEulerVectorToRef(t.rotation, scratch.r);
		Matrix.ComposeToRef(t.scaling, q, t.position, scratch.local);
		out.multiplyToRef(scratch.local, out);
		n = n.parent;
	}
	return n === root;
}

/** Whether a part draws: enabled, visible, whole. */
export function shows(mesh: AbstractMesh): boolean {
	return mesh.isEnabled() && mesh.isVisible && mesh.visibility === 1 && !mesh.isDisposed();
}

export interface PoseWatch {
	/** Counts up each time the pose changes. */
	readonly version: number;
	/** Frames the pose has held since it last changed (0: it changed this frame). */
	readonly held: number;
	/** Every part could be placed under the root. */
	readonly placeable: boolean;
	dispose(): void;
}

/** Watches `parts` under `root`, once a frame before the scene draws. */
export function watchPose(
	scene: Scene,
	root: TransformNode,
	parts: readonly AbstractMesh[]
): PoseWatch {
	const places = parts.map(() => new Float32Array(16).fill(NaN));
	const shown = parts.map(() => false);
	const m = new Matrix();
	const state = { version: 0, held: 0, placeable: true };
	const observer = scene.onBeforeRenderObservable.add(() => {
		let changed = false;
		state.placeable = true;
		parts.forEach((part, i) => {
			const on = shows(part);
			if (!placeUnder(part, root, m)) state.placeable = false;
			const place = places[i]!;
			let same = on === shown[i];
			for (let k = 0; same && k < 16; k++) same = place[k] === m.m[k];
			if (!same) {
				changed = true;
				shown[i] = on;
				place.set(m.m);
			}
		});
		if (changed) {
			state.version++;
			state.held = 0;
		} else state.held++;
	});
	return {
		get version() {
			return state.version;
		},
		get held() {
			return state.held;
		},
		get placeable() {
			return state.placeable;
		},
		dispose() {
			scene.onBeforeRenderObservable.remove(observer);
		}
	};
}
