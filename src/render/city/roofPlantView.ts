// The rooftop plant (#1215, the city upgrade's slice N6, standard; `?roofplant=old`
// the roofs' boxes as they were), drawn: core/city/roofPlant says where each duct,
// pipe, turbine and cabinet stands; this instances them (kitView.ts InstanceSet,
// as the street's props) and takes a building's pieces away when it comes down.
//
// One draw call per item within reach (core/city/budget: 110 m on a desktop, 66
// on low power), and one per far box past it, out to PLANT_FAR: the long and the
// tall pieces as boxes (core/city/roofPlant PLANT_BOXES), as the roofs' plant was
// drawn before. The prop shader's screen-door dissolve hands one to the other.
//
// The gather walks only the pieces in the cells round the eye (a 64 m grid)
// every GATHER_SLACK of travel. The pieces are the sealed `roofplant` kit, loaded
// after the city is up: until then, and if it fails, the roofs go without their
// ducts, vents and cabinets (their boxes are already off the shell); the far
// boxes are built here and stand regardless.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import {
	GATHER_SLACK,
	PLANT_FAR,
	reachOf,
	standInsOf,
	LOW_POWER_REACH
} from '../../core/city/budget';
import type { Placement } from '../../core/city/dressing';
import type { ItemRef } from '../../core/city/kits';
import {
	PLANT_BOXES,
	plantBoxGeometry,
	plantFor,
	type PlantBox,
	type PlantPiece
} from '../../core/city/roofPlant';
import { WORLD_GROUP } from '../groups';
import { InstanceSet, loadKit, proceduralSource, type ItemSource, type KitItems } from './kitView';
import type { CityLook } from './looks';

/** The gather's cells on plan (m). */
const CELL = 64;

export interface RoofPlantView {
	/** Parent of the instances: enabled with the city. */
	readonly root: Mesh;
	/** Settles once the pieces are up, or failed to load: the visual capture waits on it with the props. */
	readonly ready: Promise<void>;
	/** Building `id` coming down: its pieces go with it. */
	fell(id: number): void;
	/** A new run: every building's pieces back. */
	reset(): void;
	/** Draw calls and triangles this frame. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

/** A far box as an item, in its piece's own colour. */
function boxSource(scene: Scene, item: PlantBox): ItemSource {
	const g = plantBoxGeometry(item);
	const [r, gr, b] = PLANT_BOXES[item].colour;
	const n = g.positions.length / 3;
	const colors = new Float32Array(n * 4);
	for (let i = 0; i < n; i++) colors.set([r, gr, b, 1], i * 4);
	return proceduralSource(scene, item, {
		positions: Float32Array.from(g.positions),
		indices: Uint32Array.from(g.indices),
		colors
	});
}

export function createRoofPlantView(
	scene: Scene,
	pieces: readonly PlantPiece[],
	look: CityLook,
	{ lowPower }: { lowPower: boolean }
): RoofPlantView {
	const root = new Mesh('Rooftop plant', scene);
	root.renderingGroupId = WORLD_GROUP;
	root.isPickable = false;
	let set: InstanceSet | null = null;
	let disposed = false;
	const drawn = plantFor(pieces, lowPower);
	const fallen = new Set<number>();
	const byPlacement = new Map<Placement, PlantPiece>();
	const cells = new Map<string, PlantPiece[]>();
	const gathered = new Vector3(Infinity, 0, 0);
	const eye = new Vector3();
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	const key = (cx: number, cz: number) => `${cx},${cz}`;
	const farthest = PLANT_FAR * (lowPower ? LOW_POWER_REACH : 1);
	for (const p of drawn) {
		byPlacement.set(p.placement, p);
		const k = key(Math.floor(p.placement.x / CELL), Math.floor(p.placement.z / CELL));
		const list = cells.get(k);
		if (list) list.push(p);
		else cells.set(k, [p]);
	}

	/** The pieces in the cells round `at`, within the farthest box's reach and its slack. */
	const nearby = (at: Vector3): Placement[] => {
		const r = farthest + GATHER_SLACK;
		const out: Placement[] = [];
		for (let cx = Math.floor((at.x - r) / CELL); cx <= Math.floor((at.x + r) / CELL); cx++)
			for (let cz = Math.floor((at.z - r) / CELL); cz <= Math.floor((at.z + r) / CELL); cz++)
				for (const p of cells.get(key(cx, cz)) ?? []) out.push(p.placement);
		return out;
	};

	const gather = (at: Vector3) => {
		if (!set) return;
		set.replace(nearby(at));
		set.updateFixed(at);
	};

	const kitLoad: Promise<KitItems> = loadKit(scene, 'roofplant').catch((error: unknown) => {
		console.warn('Macross City: the rooftop plant kit did not load; its pieces go.', error);
		return new Map() as KitItems;
	});
	const ready = kitLoad
		.then((kit) => {
			if (disposed || !drawn.length) return;
			const sources = new Map<ItemRef, ItemSource>(kit);
			for (const item of Object.keys(PLANT_BOXES) as PlantBox[])
				sources.set(item, boxSource(scene, item));
			// One of each item builds its group; the gather swaps in the pieces round the eye.
			const kinds = new Map<ItemRef, Placement>();
			for (const p of drawn)
				if (!kinds.has(p.placement.item)) kinds.set(p.placement.item, p.placement);
			set = new InstanceSet(scene, sources, [...kinds.values()], {
				name: 'Rooftop plant',
				look,
				parent: root,
				shaded: true,
				reach: (item) => reachOf(item, lowPower),
				standIns: (item) => standInsOf(item, lowPower)
			});
			// Gone with its building.
			set.setHider((p) => {
				const piece = byPlacement.get(p);
				return !piece || fallen.has(piece.building);
			});
			set.replace([]);
			observer = scene.onBeforeRenderObservable.add(() => {
				const camera = scene.activeCamera;
				if (!camera || !set) return;
				eye.copyFrom(camera.globalPosition);
				set.setEye(eye);
				if (Vector3.DistanceSquared(eye, gathered) > GATHER_SLACK * GATHER_SLACK) {
					gathered.copyFrom(eye);
					gather(gathered);
				}
			});
			console.info(`Macross City rooftop plant: ${drawn.length} pieces`);
		})
		.catch((error: unknown) => {
			console.warn('Macross City: the rooftop plant did not load; the roofs go without.', error);
		});

	const refresh = () => {
		if (set && Number.isFinite(gathered.x)) gather(gathered);
	};

	return {
		root,
		ready,
		fell(id) {
			if (fallen.has(id)) return;
			fallen.add(id);
			refresh();
		},
		reset() {
			if (!fallen.size) return;
			fallen.clear();
			refresh();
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
