// The hold's wall base and end doors in plated, vented, piped detail (#1217,
// the city upgrade's slice N8, standard; `?holdjoin=off` the plain wall),
// drawn: core/city/holdJoin says where each piece stands; this instances them
// (kitView.ts InstanceSet, as the street's props). Nothing in it breaks or
// falls: the hold's walls do not.
//
// A few hundred pieces round the hold, every one offered to the set, which
// uploads those within reach (core/city/budget: 120 m on a desktop, 0.6 of that
// on low power) and re-uploads as the eye moves on. One draw call per item kind
// in reach, eight kinds at most. The kit is sealed and loaded after the city is
// up: until then, and if it fails, the wall is plain, as before.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { GATHER_SLACK, reachOf } from '../../core/city/budget';
import type { Placement } from '../../core/city/dressing';
import { WORLD_GROUP } from '../groups';
import { InstanceSet, loadKit } from './kitView';
import type { CityLook } from './looks';

export interface HoldJoinView {
	/** Parent of the instances: enabled with the city. */
	readonly root: Mesh;
	/** Settles once the pieces are up, or failed to load: the visual capture waits on it with the props. */
	readonly ready: Promise<void>;
	/** Draw calls and triangles this frame. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

export function createHoldJoinView(
	scene: Scene,
	placements: readonly Placement[],
	look: CityLook,
	{ lowPower }: { lowPower: boolean }
): HoldJoinView {
	const root = new Mesh('Hold join', scene);
	root.renderingGroupId = WORLD_GROUP;
	root.isPickable = false;
	const eye = new Vector3();
	const uploaded = new Vector3(Infinity, 0, 0);
	let set: InstanceSet | null = null;
	let disposed = false;
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	const ready = loadKit(scene, 'holdjoin')
		.then((kit) => {
			if (disposed || !placements.length) return;
			set = new InstanceSet(scene, kit, placements, {
				name: 'Hold join',
				look,
				parent: root,
				shaded: true,
				reach: (item) => reachOf(item, lowPower)
			});
			observer = scene.onBeforeRenderObservable.add(() => {
				const camera = scene.activeCamera;
				if (!camera || !set) return;
				eye.copyFrom(camera.globalPosition);
				set.setEye(eye);
				if (Vector3.DistanceSquared(eye, uploaded) > GATHER_SLACK * GATHER_SLACK) {
					uploaded.copyFrom(eye);
					set.updateFixed(uploaded);
				}
			});
			console.info(`Macross City hold join: ${placements.length} pieces`);
		})
		.catch((error: unknown) => {
			console.warn('Macross City: the hold join did not load; the walls stay plain.', error);
		});
	return {
		root,
		ready,
		stats: () => set?.stats() ?? { drawCalls: 0, triangles: 0 },
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			set?.dispose();
			root.dispose();
		}
	};
}
