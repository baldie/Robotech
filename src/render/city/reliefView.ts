// Kit relief on the low-rise streets' walls (#1051, the city upgrade's slice 4,
// standard; `?relief=old` the walls as they were), drawn: core/city/relief says
// where each piece stands; this instances them (kitView.ts InstanceSet, as the
// street's props), each in its building's trim shade (one tint per instance,
// core/city/slots), and takes a building's pieces away when it comes down.
//
// One draw call per piece kind within reach (core/city/budget, 120 m on a
// desktop, 72 on low power): a head, a sill, a balcony and a shopfront of each
// kind the street has. Past the reach the painted facade is all there is, as
// before, and the prop shader's screen-door dissolve hands one to the other,
// so nothing pops. Only the walls turned toward the eye are uploaded.
//
// The gather walks only the pieces in the cells round the eye (a 64 m grid),
// not the city's tens of thousands, every GATHER_SLACK of travel. The head and
// sill are built here (core/city/relief reliefGeometry); the balcony and the
// shopfronts are the sealed `relief` kit, loaded after the city is up: until
// then, and if it fails, the walls go without them.
//
// The towers' relief (#1052, core/city/towerRelief; `?towers=old` without)
// joins it: fins, bands and podium canopies gathered the same way over their
// own reach, and the crowns, a few hundred in a city, always offered to the
// set, which draws each within its 1,100 m (the skyline keeps them) and from
// every side (seen from above, a crown's far walls show too).
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { GATHER_SLACK, reachOf } from '../../core/city/budget';
import type { Placement } from '../../core/city/dressing';
import type { ItemRef } from '../../core/city/kits';
import type { CityLayout } from '../../core/city/layout';
import {
	facesEye,
	RELIEF,
	reliefGeometry,
	RELIEF_BOXES,
	reliefSteps,
	type ReliefPiece
} from '../../core/city/relief';
import { TOWER_RELIEF, towerSteps } from '../../core/city/towerRelief';
import { WORLD_GROUP } from '../groups';
import { InstanceSet, loadKit, proceduralSource, type ItemSource, type KitItems } from './kitView';
import type { CityLook } from './looks';

/** The gather's cells on plan (m). */
const CELL = 64;

/** Milliseconds of placing pieces done before it gives the frame back. */
const SLICE_MS = 4;

/** Gives the event loop back for a task: a message, not a timer, which the visual check's fake clock would hold. */
function yieldTask(): Promise<void> {
	return new Promise((resolve) => {
		const channel = new MessageChannel();
		channel.port1.onmessage = () => {
			channel.port1.close();
			resolve();
		};
		channel.port2.postMessage(null);
	});
}

export interface ReliefView {
	/** Parent of the instances: enabled with the city. */
	readonly root: Mesh;
	/** Settles once the pieces are up, or failed to load: the visual capture waits on it with the props. */
	readonly ready: Promise<void>;
	/** Every piece placed (empty until `ready`). */
	pieces(): readonly ReliefPiece[];
	/** Building `id` coming down: its pieces go with it. */
	fell(id: number): void;
	/** A new run: every building's pieces back. */
	reset(): void;
	/** Draw calls and triangles this frame. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

/** A procedural piece as an item: every corner trim (paint 1), so it takes its instance's tint. */
function boxSource(scene: Scene, item: keyof typeof RELIEF_BOXES): ItemSource {
	const g = reliefGeometry(item);
	const n = g.positions.length / 3;
	const colors = new Float32Array(n * 4).fill(1);
	const source = proceduralSource(scene, item, {
		positions: Float32Array.from(g.positions),
		indices: Uint32Array.from(g.indices),
		colors
	});
	for (const { mesh } of source.parts)
		mesh.setVerticesData('paint', new Float32Array(mesh.getTotalVertices()).fill(1), false, 1);
	return source;
}

export function createReliefView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{
		lowPower,
		low = true,
		towers = true
	}: {
		lowPower: boolean;
		/** The low rise's relief (#1051; `?relief=old` without). */
		low?: boolean;
		/** The towers' relief (#1052; `?towers=old` without). */
		towers?: boolean;
	}
): ReliefView {
	const root = new Mesh('Facade relief', scene);
	root.renderingGroupId = WORLD_GROUP;
	root.isPickable = false;
	let set: InstanceSet | null = null;
	let disposed = false;
	let all: ReliefPiece[] = [];
	const fallen = new Set<number>();
	const byPlacement = new Map<Placement, ReliefPiece>();
	const cells = new Map<string, ReliefPiece[]>();
	const crowns: Placement[] = [];
	const gathered = new Vector3(Infinity, 0, 0);
	const eye = new Vector3();
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	const key = (cx: number, cz: number) => `${cx},${cz}`;
	const farthest = Math.max(
		reachOf(RELIEF.head, lowPower),
		reachOf(RELIEF.balcony, lowPower),
		reachOf('relief/shop-ramen', lowPower),
		...(towers
			? [
					reachOf(TOWER_RELIEF.fin, lowPower),
					reachOf(TOWER_RELIEF.band, lowPower),
					reachOf(TOWER_RELIEF.canopy, lowPower)
				]
			: [])
	);

	/** The pieces in the cells round `at`, within reach and its slack. */
	const nearby = (at: Vector3): Placement[] => {
		const r = farthest + GATHER_SLACK;
		const out: Placement[] = [...crowns];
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

	// The balcony and shopfronts' kit, only for the low rise; the towers' pieces are all built here,
	// so a kit that fails to load takes only its own pieces with it.
	const kitLoad: Promise<KitItems> = low
		? loadKit(scene, 'relief').catch((error: unknown) => {
				console.warn(
					'Macross City: the relief kit did not load; its balconies and shopfronts go.',
					error
				);
				return new Map() as KitItems;
			})
		: Promise.resolve(new Map() as KitItems);
	const ready = kitLoad
		.then(async (kit) => {
			if (disposed) return;
			const sources = new Map<ItemRef, ItemSource>(kit);
			sources.set(RELIEF.head, boxSource(scene, RELIEF.head));
			sources.set(RELIEF.sill, boxSource(scene, RELIEF.sill));
			for (const item of [
				TOWER_RELIEF.fin,
				TOWER_RELIEF.band,
				TOWER_RELIEF.canopy,
				TOWER_RELIEF.crown
			])
				sources.set(item, boxSource(scene, item));
			// A slice of buildings a task (#675's rule): the frame is never held up for it.
			let since = performance.now();
			for (const steps of [
				...(low ? [reliefSteps(layout)] : []),
				...(towers ? [towerSteps(layout)] : [])
			])
				for (;;) {
					const r = steps.next();
					if (r.done) {
						all = all.concat(r.value);
						break;
					}
					if (performance.now() - since > SLICE_MS) {
						await yieldTask();
						if (disposed) return;
						since = performance.now();
					}
				}
			for (const p of all) {
				byPlacement.set(p.placement, p);
				if (p.kind === 'crown') {
					crowns.push(p.placement);
					continue;
				}
				const k = key(Math.floor(p.placement.x / CELL), Math.floor(p.placement.z / CELL));
				const list = cells.get(k);
				if (list) list.push(p);
				else cells.set(k, [p]);
			}
			// One of each item builds its group; the gather swaps in the pieces round the eye.
			const kinds = new Map<ItemRef, Placement>();
			for (const p of all)
				if (!kinds.has(p.placement.item)) kinds.set(p.placement.item, p.placement);
			set = new InstanceSet(scene, sources, [...kinds.values()], {
				name: 'Facade relief',
				look,
				parent: root,
				shaded: true,
				reach: (item) => reachOf(item, lowPower)
			});
			set.setTinter((p) => byPlacement.get(p)?.tint ?? null);
			// Gone with its building; and a wall turned away from the eye uploads nothing.
			set.setHider((p) => {
				const piece = byPlacement.get(p);
				if (!piece) return true;
				if (fallen.has(piece.building)) return true;
				return piece.kind !== 'crown' && !facesEye(piece, gathered, GATHER_SLACK);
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
			console.info(`Macross City facade relief: ${all.length} pieces`);
		})
		.catch((error: unknown) => {
			console.warn('Macross City: the facade relief did not load; the walls go without.', error);
		});

	const refresh = () => {
		if (set && Number.isFinite(gathered.x)) gather(gathered);
	};

	return {
		root,
		ready,
		pieces: () => all,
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
