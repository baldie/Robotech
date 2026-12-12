// David's prop kits in Macross City (#318): the street dressing of
// core/city/dressing, instanced from the kits (kitView.ts). Nothing moves: the
// city was evacuated, every car stands where it stopped (#331).
//
// Never ahead of the city: biome.ts builds the city first and calls this
// after, and the kits are fetched then, in the background; the props appear
// when they arrive. Until then (and if a fetch fails) the streets are the
// shell's, less the kinds the kits stand in for. The visual capture waits for
// them on CITY_PROPS_SETTLED (render/settle.ts), the game never does.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { dressCity, type Placement } from '../../core/city/dressing';
import { GATHER_SLACK, reachOf, standInsOf } from '../../core/city/budget';
import type { CityLayout } from '../../core/city/layout';
import { isTreeItem, KIT_IDS, LAMP_ITEM, type KitId } from '../../core/city/kits';
import { WORLD_GROUP } from '../groups';
import { CITY_PROPS_SETTLED, type SettledTarget } from '../settle';
import {
	InstanceSet,
	loadKit,
	proceduralSource,
	type Charrer,
	type Hazard,
	type KitItems,
	type Poser,
	type Tinter
} from './kitView';
import { lampGeometry } from './build';
import type { ItemRef } from '../../core/city/kits';
import type { CityLook } from './looks';

export interface CityProps {
	/** Parent of every prop: enable or disable it with the city. */
	readonly root: Mesh;
	readonly placements: readonly Placement[];
	/** Settles when the props are up, or have failed to load. */
	readonly ready: Promise<void>;
	/**
	 * Breakable props (#224): the matrix of a broken placement. Never called
	 * unless set; `refresh` writes the named items' instances again.
	 */
	setPoser(poser: Poser | null): void;
	/** Burnt trees (#480): how charred each tree is; `refresh` writes it again. */
	setCharrer(charrer: Charrer | null): void;
	/** Burnt-out cars (#479): the tint a car is drawn with in place of its paint. */
	setTinter(tinter: Tinter | null): void;
	/** Car hazard lights (#807): which cars' lamps are lit; `refresh` writes it again. */
	setHazard(hazard: Hazard | null): void;
	refresh(items: ReadonlySet<ItemRef>): void;
	/**
	 * A load of the street's own that the capture should wait for with the
	 * props (#1060: the air conditioners' kit). Call before the props settle:
	 * as the biome is built.
	 */
	holdSettle?(load: Promise<unknown>): void;
	dispose(): void;
}

/** The eye moves this far before the fixed instances in reach are gathered again. */
const REGATHER = GATHER_SLACK;

export function createCityProps(
	scene: Scene,
	layout: CityLayout,
	{
		lowPower,
		look,
		extra = []
	}: {
		lowPower: boolean;
		look: CityLook;
		/** Cars standing beside the layout's: the evacuation's jams (#336). */
		extra?: readonly Placement[];
	}
): CityProps {
	const root = new Mesh('City props', scene);
	root.renderingGroupId = WORLD_GROUP;
	root.isPickable = false;
	const placements = extra.length
		? [...dressCity(layout, { lowPower }), ...extra]
		: dressCity(layout, { lowPower });
	const kitsUsed = new Set<KitId>();
	for (const p of placements) kitsUsed.add(p.item.split('/')[0] as KitId);

	let set: InstanceSet | null = null;
	let poser: Poser | null = null;
	let charrer: Charrer | null = null;
	let tinter: Tinter | null = null;
	let hazard: Hazard | null = null;
	const gathered = new Vector3(Infinity, 0, 0);
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	let disposed = false;
	const holds: Promise<unknown>[] = [];
	const ready = Promise.all(
		[...kitsUsed].filter((id) => KIT_IDS.includes(id)).map((id) => loadKit(scene, id))
	)
		.then((kits) => {
			if (disposed) return;
			const sources = new Map([...kits.flatMap((k: KitItems) => [...k])]);
			// The street lamp is the shell's own T-lamp, instanced (#386; always, #412).
			sources.set(LAMP_ITEM, proceduralSource(scene, LAMP_ITEM, lampGeometry()));
			set = new InstanceSet(scene, sources, placements, {
				name: 'City props',
				look,
				parent: root,
				shaded: true,
				reach: (item) => reachOf(item, lowPower),
				standIns: (item) => standInsOf(item, lowPower),
				charrable: isTreeItem
			});
			set.setPoser(poser);
			set.setCharrer(charrer);
			set.setTinter(tinter);
			set.setHazard(hazard);
			const eye = new Vector3();
			observer = scene.onBeforeRenderObservable.add(() => {
				const camera = scene.activeCamera;
				if (!camera || !set) return;
				eye.copyFrom(camera.globalPosition);
				set.setEye(eye);
				if (Vector3.DistanceSquared(eye, gathered) > REGATHER * REGATHER) {
					gathered.copyFrom(eye);
					set.updateFixed(eye);
				}
			});
			const stats = () => set?.stats();
			console.info(`Macross City props: ${placements.length} placed`, stats());
		})
		.catch((error: unknown) => {
			console.warn('Macross City: the prop kits did not load; the streets go without.', error);
		})
		.then(() => Promise.allSettled(holds))
		.then(() => {
			(globalThis as SettledTarget)[CITY_PROPS_SETTLED] = true;
		});
	return {
		root,
		placements,
		ready,
		setPoser(next) {
			poser = next;
			set?.setPoser(next);
		},
		setCharrer(next) {
			charrer = next;
			set?.setCharrer(next);
		},
		setTinter(next) {
			tinter = next;
			set?.setTinter(next);
		},
		setHazard(next) {
			hazard = next;
			set?.setHazard(next);
		},
		refresh(items) {
			if (set && Number.isFinite(gathered.x)) set.updateFixed(gathered, items);
		},
		holdSettle(load) {
			holds.push(load);
		},
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			set?.dispose();
			root.dispose();
		}
	};
}
