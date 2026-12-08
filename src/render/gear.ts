/**
 * Turns the hero's landing gear (#229). The slice keeps each gear leg and door
 * as a pivot node at its hinge (tools/assets/config.ts, `articulate`); this
 * sets their rotations from core/gear's pose. The pose is in the glTF's own
 * frame, and so are these nodes' local transforms: the loader's handedness flip
 * sits on the model's root, above them, so the quaternions go in unchanged.
 */
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { GEAR_PARTS, type GearPart, type GearPose } from '../core/gear/gear';

export interface GearView {
	pose(pose: GearPose): void;
}

const LEGS: readonly GearPart[] = ['Gear.Nose', 'Gear.Main'];

/** Null, with a warning, when the model has no gear pivots: it then flies as authored. */
export function createGearView(nodes: readonly TransformNode[]): GearView | null {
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
	return {
		pose({ turn, legsShown }) {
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
