/**
 * Turns the hero's landing gear (#229). The slice keeps each gear leg and door
 * as a pivot node at its hinge (tools/assets/config.ts, `articulate`); this
 * sets their rotations from core/gear's pose. The pose is in the glTF's own
 * frame, and so are these nodes' local transforms: the loader's handedness flip
 * sits on the model's root, above them, so the quaternions go in unchanged.
 */
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { GEAR_PARTS, type GearPart, type GearPose } from '../core/gear/gear';
import { placeUnder } from './craftPose';

/** The gear as drawn: core's pose, and how far the nose leg is pressed up into the body. */
export interface DrawnGear extends GearPose {
	/** Metres up the body's own up (#2980, render/catapultCrouch); absent: at full length. */
	readonly noseLift?: number;
}

export interface GearView {
	pose(pose: DrawnGear): void;
}

const LEGS: readonly GearPart[] = ['Gear.Nose', 'Gear.Main'];

/**
 * Null, with a warning, when the model has no gear pivots: it then flies as
 * authored. `body` is the craft's node the gear hangs under, its y the body's
 * up; without it the nose leg is never pressed (`noseLift`).
 */
export function createGearView(
	nodes: readonly TransformNode[],
	body: TransformNode | null = null
): GearView | null {
	const found = new Map<GearPart, TransformNode>();
	for (const part of GEAR_PARTS) {
		const node = nodes.find((n) => n.name === part);
		if (node) found.set(part, node);
	}
	if (found.size !== GEAR_PARTS.length) {
		const missing = GEAR_PARTS.filter((p) => !found.has(p));
		console.warn(`gear: the hero has no ${missing.join(', ')}; the gear stays as modelled`);
		return null;
	}
	for (const node of found.values()) node.rotationQuaternion ??= Quaternion.Identity();
	const nose = found.get('Gear.Nose')!;
	/** Where the nose leg hangs at full length, kept while it is pressed up; null while it is not. */
	let home: Vector3 | null = null;
	const place = new Matrix();
	const by = new Vector3();
	/** Moves the nose leg, and nothing else, `lift` metres up the body from where it hangs. */
	const press = (lift: number) => {
		if (lift === 0) {
			if (home) nose.position.copyFrom(home);
			home = null;
			return;
		}
		home ??= nose.position.clone();
		// The model's scale, and any turn between the body and the leg's parent.
		if (!nose.parent || !body || !placeUnder(nose.parent, body, place)) return;
		Vector3.TransformNormalFromFloatsToRef(0, lift, 0, place.invert(), by);
		home.addToRef(by, nose.position);
	};
	return {
		pose({ turn, legsShown, noseLift = 0 }) {
			press(noseLift);
			for (const [part, node] of found) {
				const q = turn[part];
				node.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
			}
			for (const leg of LEGS) {
				const node = found.get(leg)!;
				if (node.isEnabled(false) !== legsShown) node.setEnabled(legsShown);
			}
		}
	};
}
