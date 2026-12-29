// Pre-built buildings (#1295, core/city/prefabs; standard), drawn: each prefab building's model, instanced
// from the sealed `prefabs` kit (kitView.ts InstanceSet, as the street's
// props), stood where the layout put it. Its parts are the shell's (render/
// city/build prefabStandIn): set in from its walls, they stand in for it past
// its reach and while the kit loads, and they sink and turn to rubble with it.
// So the model goes the moment its building starts to come down (#454). A home
// of the Earth town (#2912) has no stand-in to sink, its windows being
// see-through: its model shudders and sinks itself, and goes as it settles (#3547).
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
import { prefabOf, prefabPlacements } from '../../core/city/prefabs';
import type { CityLayout } from '../../core/city/layout';
import { WORLD_GROUP } from '../groups';
import { InstanceSet, loadKit, placementMatrix } from './kitView';
import type { CityLook } from './looks';

export interface PrefabView {
	/** Parent of the instances: enabled with the city. */
	readonly root: Mesh;
	/** Settles once the models are up, or failed to load: the visual capture waits on it with the props. */
	readonly ready: Promise<void>;
	/**
	 * Building `id` coming down: its model goes, the shell's stand-in sinking in
	 * its place; one with no stand-in stays, for `move` to sink until `settle`.
	 */
	fell(id: number): void;
	/** Puts a sinking model (dx, dy, dz) m from where it stood; nothing for a building whose stand-in sinks. */
	move(id: number, dx: number, dy: number, dz: number): void;
	/** Building `id` is rubble: its model goes, if it was still sinking. */
	settle(id: number): void;
	/** A new run: every model back. */
	reset(): void;
	/** Draw calls and triangles this frame. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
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
	/** The models sinking now (#3547): how far each is from where it stood. */
	const sinking = new Map<number, { dx: number; dy: number; dz: number }>();
	/** The buildings whose stand-in draws nothing, by their model's item. */
	const bare = new Map<number, ItemRef>(
		pieces
			.filter(({ building }) => prefabOf(layout.buildings[building]!.prefab!).standIn?.length === 0)
			.map(({ placement, building }) => [building, placement.item])
	);
	const eye = new Vector3();
	const uploaded = new Vector3(Infinity, 0, 0);
	const sets: InstanceSet[] = [];
	let disposed = false;
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	const upload = (only?: ReadonlySet<ItemRef>) => {
		if (Number.isFinite(uploaded.x)) for (const set of sets) set.updateFixed(uploaded, only);
	};
	const hide = (id: number) => {
		if (fallen.has(id) || !owner.size) return;
		fallen.add(id);
		upload();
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
								: id === 'homes'
									? 'Worn homes'
									: id === 'ruins'
										? 'Standing ruins'
										: 'Prefab buildings',
					look,
					parent: root,
					shaded: true,
					// The building's shadow hull casts for its model (city/shadowHull.ts, #1650).
					shadow: 'hull',
					reach: (item) => reachOf(item, lowPower),
					standIns: (item) => standInsOf(item, lowPower)
				});
				set.setHider((p) => fallen.has(owner.get(p) ?? -1));
				set.setPoser((p, out, at) => {
					const by = sinking.size ? sinking.get(owner.get(p) ?? -1) : undefined;
					if (!by) return false;
					placementMatrix(out, at, p);
					out[at * 16 + 12]! += by.dx;
					out[at * 16 + 13]! += by.dy;
					out[at * 16 + 14]! += by.dz;
					return true;
				});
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
			if (bare.has(id)) sinking.set(id, { dx: 0, dy: 0, dz: 0 });
			else hide(id);
		},
		move(id, dx, dy, dz) {
			if (!sinking.has(id)) return;
			sinking.set(id, { dx, dy, dz });
			upload(new Set([bare.get(id)!]));
		},
		settle(id) {
			if (sinking.delete(id)) hide(id);
		},
		reset() {
			if (!fallen.size && !sinking.size) return;
			fallen.clear();
			sinking.clear();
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
