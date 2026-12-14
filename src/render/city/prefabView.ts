// Pre-built buildings (#1295, core/city/prefabs; standard, `?prefabs=old` the
// generated ones everywhere), drawn: each prefab building's model, instanced
// from the sealed `prefabs` kit (kitView.ts InstanceSet, as the street's
// props), stood where the layout put it. Its parts are the shell's (render/
// city/build prefabStandIn): set in from its walls, they stand in for it past
// its reach and while the kit loads, and they sink and turn to rubble with it.
// So the model goes the moment its building starts to come down (#454).
//
// A few in a city (PREFAB.max), so every one is offered to the set, which
// uploads those within reach (core/city/budget) and re-uploads as the eye
// moves on. One draw call per prefab kind in reach. River City's landmark
// towers (#1294) are prefabs of the `towers` kit: a set of their own, fetched
// only by a city that has one, their coarse copies (`.far`) past their reach.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { GATHER_SLACK, reachOf, standInsOf } from '../../core/city/budget';
import type { Placement } from '../../core/city/dressing';
import type { ItemRef, KitId } from '../../core/city/kits';
import { prefabItem, prefabOf } from '../../core/city/prefabs';
import type { CityLayout } from '../../core/city/layout';
import { WORLD_GROUP } from '../groups';
import { InstanceSet, loadKit } from './kitView';
import type { CityLook } from './looks';

export interface PrefabView {
	/** Parent of the instances: enabled with the city. */
	readonly root: Mesh;
	/** Settles once the models are up, or failed to load: the visual capture waits on it with the props. */
	readonly ready: Promise<void>;
	/** Building `id` coming down: its model goes, the shell's stand-in sinks in its place. */
	fell(id: number): void;
	/** A new run: every model back. */
	reset(): void;
	/** Draw calls and triangles this frame. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

/** Each prefab building's model as a placement, with the building it is. */
export function prefabPlacements(
	layout: CityLayout
): { readonly placement: Placement; readonly building: number }[] {
	const out: { placement: Placement; building: number }[] = [];
	layout.buildings.forEach((b, building) => {
		const p = b.prefab;
		if (!p) return;
		// A walk-in one (#1381): the `openprefabs` kit's model, at its own scale.
		const item: ItemRef = prefabItem(p);
		const scale = prefabOf(p).enter?.scale ?? 1;
		out.push({
			placement: { item, x: p.x, y: p.y, z: p.z, yaw: p.yaw, scale, prop: -1 },
			building
		});
	});
	return out;
}

export function createPrefabView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{ lowPower }: { lowPower: boolean }
): PrefabView {
	const root = new Mesh('Prefab buildings', scene);
	root.renderingGroupId = WORLD_GROUP;
	root.isPickable = false;
	const pieces = prefabPlacements(layout);
	const owner = new Map<Placement, number>(pieces.map((p) => [p.placement, p.building]));
	const fallen = new Set<number>();
	const eye = new Vector3();
	const uploaded = new Vector3(Infinity, 0, 0);
	const sets: InstanceSet[] = [];
	let disposed = false;
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	const upload = () => {
		if (Number.isFinite(uploaded.x)) for (const set of sets) set.updateFixed(uploaded);
	};
	// Each kit's placements: Tactical City's buildings, River City's landmark towers.
	const byKit = new Map<KitId, Placement[]>();
	for (const { placement } of pieces) {
		const kit = placement.item.split('/')[0] as KitId;
		byKit.set(kit, [...(byKit.get(kit) ?? []), placement]);
	}
	const loads = [...byKit].map(([id, placements]) =>
		loadKit(scene, id)
			.then((kit) => {
				if (disposed) return;
				const set = new InstanceSet(scene, kit, placements, {
					name:
						id === 'towers'
							? 'Landmark towers'
							: id === 'openprefabs'
								? 'Walk-in prefab buildings'
								: 'Prefab buildings',
					look,
					parent: root,
					shaded: true,
					reach: (item) => reachOf(item, lowPower),
					standIns: (item) => standInsOf(item, lowPower)
				});
				set.setHider((p) => fallen.has(owner.get(p) ?? -1));
				sets.push(set);
				if (Number.isFinite(uploaded.x)) set.updateFixed(uploaded);
				console.info(`Macross City prefab buildings (${id}): ${placements.length}`);
			})
			.catch((error: unknown) => {
				console.warn(
					`Macross City: the prefab buildings (${id}) did not load; their stand-ins stay.`,
					error
				);
			})
	);
	if (loads.length)
		observer = scene.onBeforeRenderObservable.add(() => {
			const camera = scene.activeCamera;
			if (!camera || !sets.length) return;
			eye.copyFrom(camera.globalPosition);
			for (const set of sets) set.setEye(eye);
			if (Vector3.DistanceSquared(eye, uploaded) > GATHER_SLACK * GATHER_SLACK) {
				uploaded.copyFrom(eye);
				for (const set of sets) set.updateFixed(uploaded);
			}
		});
	const ready = Promise.all(loads).then(() => undefined);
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
		stats: () =>
			sets.reduce(
				(a, set) => {
					const s = set.stats();
					return { drawCalls: a.drawCalls + s.drawCalls, triangles: a.triangles + s.triangles };
				},
				{ drawCalls: 0, triangles: 0 }
			),
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			for (const set of sets) set.dispose();
			root.dispose();
		}
	};
}
