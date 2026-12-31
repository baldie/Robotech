// A pose worked out only when it can be seen (#3414). A wave has up to 16 Invid in a town,
// most of them behind the camera, and working out one's legs is dear on a phone. So a view
// hands over how to pose a body, and it is done just before the draw, once the frame's
// camera stands where it looks from, and only if the body or its shadow could be in the
// picture. What is drawn does not change; a body out of sight just waits, with
// the latest it was given.
//
// Anything that asks where a part of a body is (a muzzle, a fist) calls `settle` first.
import { Frustum } from '@babylonjs/core/Maths/math.frustum';
import type { Plane } from '@babylonjs/core/Maths/math.plane';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { cityLookOf } from './haze';
import type { CityLook } from './looks';

/** The lowest ground a shadow could fall on (m): well under any there is, which only makes the shadow longer. */
const LOWEST = -10;

export interface LatePoses {
	/** `pose` puts the body on `root` as it is now; it reaches no further than `reach` (m) from there. Takes the place of one still waiting. */
	hold(root: TransformNode, reach: number, pose: () => void): void;
	/** Poses the body on `root` now, if it still waits. */
	settle(root: TransformNode): void;
	dispose(): void;
}

/** The furthest any of `meshes` may be from its root however it is posed (m): the room each was given. */
export const reachOf = (meshes: readonly AbstractMesh[]): number =>
	meshes.reduce((most, mesh) => {
		const { minimum: lo, maximum: hi } = mesh.getBoundingInfo().boundingBox;
		const side = (axis: 'x' | 'y' | 'z') => Math.max(Math.abs(lo[axis]), Math.abs(hi[axis]));
		return Math.max(most, Math.hypot(side('x'), side('y'), side('z')));
	}, 0);

/** Whether a ball of `reach` at (x, y, z), or anywhere on its way down the light to the ground, could be in view. */
function seen(
	planes: readonly Plane[],
	[sx, sy, sz]: CityLook['key'],
	x: number,
	y: number,
	z: number,
	reach: number
): boolean {
	const down = Math.max(0, y - LOWEST) / sy;
	return planes.every(({ normal: n, d }) => {
		const here = n.x * x + n.y * y + n.z * z + d;
		const there = here - (n.x * sx + n.y * sy + n.z * sz) * down;
		return Math.max(here, there) >= -reach;
	});
}

export function createLatePoses(scene: Scene): LatePoses {
	const waiting = new Map<TransformNode, { readonly reach: number; readonly pose: () => void }>();
	const settle = (root: TransformNode) => {
		const held = waiting.get(root);
		if (!held) return;
		waiting.delete(root);
		held.pose();
	};
	const watch = scene.onBeforeRenderObservable.add(() => {
		if (!waiting.size) return;
		const camera = scene.activeCamera;
		const planes =
			camera && Frustum.GetPlanes(camera.getViewMatrix().multiply(camera.getProjectionMatrix()));
		const { key } = cityLookOf(scene);
		for (const [root, { reach }] of waiting) {
			if (!root.isEnabled()) continue;
			const { x, y, z } = root.position;
			if (!planes || seen(planes, key, x, y, z, reach)) settle(root);
		}
	});
	return {
		hold(root, reach, pose) {
			waiting.set(root, { reach, pose });
			// Nobody to look: a test, or before there is a camera.
			if (!scene.activeCamera) settle(root);
		},
		settle,
		dispose() {
			scene.onBeforeRenderObservable.remove(watch);
			waiting.clear();
		}
	};
}
