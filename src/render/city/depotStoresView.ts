// The UN Spacy stores on each depot's apron (#1213, the city upgrade's N4,
// standard; `?depotstores=off` the bare aprons), drawn: core/city/depotStores
// says where each stands; this instances them (kitView.ts InstanceSet, as the
// street's props) and takes a depot's away when it falls (#454).
//
// A few dozen pieces in a city (at most DEPOT.max aprons), so every one is
// offered to the set, which uploads those within reach (core/city/budget:
// 220 m for the big pieces, 150 for the small, on a desktop; 0.6 of that on
// low power) and re-uploads as the eye moves on. One draw call per item kind in reach. The kit is sealed
// and loaded after the city is up: until then, and if it fails, the aprons
// are bare, as before.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { GATHER_SLACK, reachOf } from '../../core/city/budget';
import type { Placement } from '../../core/city/dressing';
import type { StorePiece } from '../../core/city/depotStores';
import { WORLD_GROUP } from '../groups';
import { InstanceSet, loadKit } from './kitView';
import type { CityLook } from './looks';

export interface DepotStoresView {
	/** Parent of the instances: enabled with the city. */
	readonly root: Mesh;
	/** Settles once the stores are up, or failed to load: the visual capture waits on it with the props. */
	readonly ready: Promise<void>;
	/** Depot `id` coming down: its stores go with it. */
	fell(id: number): void;
	/** A new run: every depot's stores back. */
	reset(): void;
	/** Draw calls and triangles this frame. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

export function createDepotStoresView(
	scene: Scene,
	pieces: readonly StorePiece[],
	look: CityLook,
	{ lowPower }: { lowPower: boolean }
): DepotStoresView {
	const root = new Mesh('Depot stores', scene);
	root.renderingGroupId = WORLD_GROUP;
	root.isPickable = false;
	const owner = new Map<Placement, number>(pieces.map((p) => [p.placement, p.building]));
	const placements = pieces.map((p) => p.placement);
	const fallen = new Set<number>();
	const eye = new Vector3();
	const uploaded = new Vector3(Infinity, 0, 0);
	let set: InstanceSet | null = null;
	let disposed = false;
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	const upload = () => {
		if (set && Number.isFinite(uploaded.x)) set.updateFixed(uploaded);
	};
	const ready = loadKit(scene, 'depotstores')
		.then((kit) => {
			if (disposed || !placements.length) return;
			set = new InstanceSet(scene, kit, placements, {
				name: 'Depot stores',
				look,
				parent: root,
				shaded: true,
				reach: (item) => reachOf(item, lowPower)
			});
			set.setHider((p) => fallen.has(owner.get(p) ?? -1));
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
			console.info(`Macross City depot stores: ${placements.length} pieces`);
		})
		.catch((error: unknown) => {
			console.warn('Macross City: the depot stores did not load; the aprons go bare.', error);
		});
	return {
		root,
		ready,
		fell(id) {
			if (fallen.has(id) || !owner.size) return;
			fallen.add(id);
			upload();
		},
		reset() {
			if (!fallen.size) return;
			fallen.clear();
			upload();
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
