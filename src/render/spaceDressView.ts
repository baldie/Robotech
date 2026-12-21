// The intruder chase dressed with EH98 bundle pieces (#1023), drawn:
// core/spaceDress says where each piece stands; this instances them with the
// props' inked, cel-banded shader (kitView.ts InstanceSet), lit by the sun.
// Off by default (Options > Experimental > Space chase dressing). The two kits
// are sealed and load after the scene is up: until then, and if they fail, the
// chase is bare, as today. Hidden with the rest of space inside the city.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { GATHER_SLACK } from '../core/city/budget';
import type { ItemRef } from '../core/city/kits';
import {
	RIM_PROP,
	spaceDressPlacements,
	spaceDressReach,
	type SpaceDress
} from '../core/spaceDress';
import { InstanceSet, loadKit } from './city/kitView';
import { CITY_LOOK, type CityLook } from './city/looks';
import { SUN_DIRECTION } from './lighting/looks';
import { WORLD_GROUP } from './groups';
import { castShadow } from './shadowPolicy';

/**
 * The props' look under the sun in space: its key the sun, harder bands than
 * the hold's soft daylight (the dark side reads), no haze, the ink kept out to
 * the wreck's reach. A colour-lighting guess.
 */
export const SPACE_PROP_LOOK: CityLook = {
	...CITY_LOOK,
	name: 'Space, inked',
	key: [SUN_DIRECTION[0], SUN_DIRECTION[1], SUN_DIRECTION[2]],
	bands: [3, 0.42, 1],
	inkFade: 2400,
	hazeRange: [1e6, 2e6, 0]
};

export interface SpaceDressView {
	/** Parent of the instances: hidden inside the city. */
	readonly root: Mesh;
	readonly ready: Promise<void>;
	/** The breach blown open or shut: the torn hull round it shows only while it is open. */
	breachOpen(on: boolean): void;
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

export function createSpaceDressView(
	scene: Scene,
	pick: SpaceDress,
	{ lowPower }: { lowPower: boolean }
): SpaceDressView | null {
	const placements = spaceDressPlacements(pick, lowPower);
	if (!placements.length) return null;
	const root = new Mesh('Space dressing', scene);
	root.renderingGroupId = WORLD_GROUP;
	root.isPickable = false;
	const eye = new Vector3();
	const uploaded = new Vector3(Infinity, 0, 0);
	let set: InstanceSet | null = null;
	let disposed = false;
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	// The torn hull round the breach (`rim` pieces): hidden until the hole is blown.
	const rimPieces = new Set(placements.filter((p) => p.prop === RIM_PROP));
	let open = false;
	const rimItems = new Set(placements.filter((p) => rimPieces.has(p)).map((p) => p.item));
	const kits = [...new Set(placements.map((p) => p.item.split('/')[0]!))] as (
		'holdjoin' | 'depotstores'
	)[];
	const ready = Promise.all(kits.map((id) => loadKit(scene, id)))
		.then((loaded) => {
			if (disposed) return;
			const sources = new Map(loaded.flatMap((k) => [...k]));
			set = new InstanceSet(scene, sources, placements, {
				name: 'Space dressing',
				look: SPACE_PROP_LOOK,
				parent: root,
				reach: (item: ItemRef) => spaceDressReach(item, lowPower),
				charrable: () => true,
				ownGeometry: true
			});
			set.setCharrer((p) => p.char ?? 0);
			set.setHider((p) => !open && rimPieces.has(p));
			// In the sun's cascades, as anything else standing in space (#1650).
			castShadow(scene, set.meshes());
			observer = scene.onBeforeRenderObservable.add(() => {
				const camera = scene.activeCamera;
				if (!camera || !set) return;
				eye.copyFrom(camera.globalPosition);
				set.setEye(eye);
				if (Vector3.DistanceSquared(eye, uploaded) > (GATHER_SLACK * 4) ** 2) {
					uploaded.copyFrom(eye);
					set.updateFixed(uploaded);
				}
			});
			console.info(`Space chase dressing (${pick}): ${placements.length} pieces`);
		})
		.catch((error: unknown) => {
			console.warn('Space chase dressing did not load; the chase stays bare.', error);
		});
	return {
		root,
		ready,
		breachOpen(on) {
			if (on === open) return;
			open = on;
			if (set && rimItems.size) set.updateFixed(uploaded, rimItems);
		},
		stats: () => set?.stats() ?? { drawCalls: 0, triangles: 0 },
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			set?.dispose();
			root.dispose();
		}
	};
}
