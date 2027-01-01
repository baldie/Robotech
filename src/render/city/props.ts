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
import { attachmentsOf } from '../../core/city/attachments';
import { hungLanterns } from '../../core/city/lanterns';
import { GATHER_SLACK, reachOf, standInsOf } from '../../core/city/budget';
import type { CityLayout } from '../../core/city/layout';
import {
	brokenOf,
	CAR_RUBBLE,
	isCar,
	isTreeItem,
	KIT_IDS,
	LAMP_HEAD,
	LAMP_ITEM,
	type KitId
} from '../../core/city/kits';
import { rubbleFor, rubbleGeometry } from '../../core/city/carRubble';
import { brokenHeaps } from '../../core/city/breakables';
import { isStreetLamp } from '../../core/city/blackout';
import { isSignal } from '../../core/city/signals';
import { isCarItem } from '../../core/city/carPaint';
import { WORLD_GROUP } from '../groups';
import { CITY_PROPS_SETTLED, type SettledTarget } from '../settle';
import {
	InstanceSet,
	loadKit,
	placementMatrix,
	proceduralSource,
	type Charrer,
	type Hazard,
	type Hider,
	type KitItems,
	type Nudge,
	type Poser
} from './kitView';
import { lampGeometry, lampHeadGeometry } from './build';
import type { ItemRef } from '../../core/city/kits';
import { createLampPools } from './lampPools';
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
	/**
	 * The swinging lanterns (#1056, render/city/lanternView): a second poser,
	 * asked after `setPoser`'s, for what that one leaves standing.
	 */
	setSwing(swing: Poser | null): void;
	/**
	 * Car hop (#2404, render/city/carHopView): a nudge to the drawn matrix of
	 * what stands, after both posers; the shadow casters never take it.
	 * `refresh` writes it again.
	 */
	setNudge(nudge: Nudge | null): void;
	/**
	 * Burnt trees (#480): how charred each tree is; a street lamp out, -1
	 * (#1055); `refresh` writes it again.
	 */
	setCharrer(charrer: Charrer | null): void;
	/** Car hazard lights (#807): which cars' lamps are lit; `refresh` writes it again. */
	setHazard(hazard: Hazard | null): void;
	/**
	 * River City's cars blown to rubble (#1044): which cars are gone. A gone
	 * car is not drawn, and its rubble (`rubbleOf`) is; `refresh` the car's
	 * item and its rubble's.
	 */
	setGone(gone: ((car: Placement) => boolean) | null): void;
	/**
	 * Props taken off the street whole (#1129, #3077: the Destroid's hatch):
	 * neither the prop nor what it leaves is drawn; `refresh` its item.
	 */
	setCleared(cleared: ((prop: Placement) => boolean) | null): void;
	/**
	 * What a prop leaves once it is gone: a River City car's rubble when it
	 * blows (#1044), a crate's or the barrier's heap when it breaks (#1210);
	 * null for anything else (the old kits' cars).
	 */
	rubbleOf(car: Placement): ItemRef | null;
	refresh(items: ReadonlySet<ItemRef>): void;
	/** What hangs on a building or stands in it (`Placement.hungOn`: a ruin's vines, #3407, its forklift, #4410), which goes down with it. */
	readonly hung: {
		/** Building `id` starts down: what hangs on it sinks with it, by `move`. */
		fell(id: number): void;
		/** Puts what hangs on a sinking building (dx, dy, dz) m from where it hung. */
		move(id: number, dx: number, dy: number, dz: number): void;
		/** Building `id` is rubble: what hung on it goes. */
		settle(id: number): void;
		/** A new run: every building stands, and what hangs on it with it. */
		reset(): void;
	};
	/**
	 * A load of the street's own that the capture should wait for with the
	 * props (#1060: the air conditioners' kit). Call before the props settle:
	 * as the biome is built.
	 */
	holdSettle?(load: Promise<unknown>): void;
	/** Building `id` coming down (#3775): the props owned by it go with it. */
	fell?(id: number): void;
	/** A new run: every building's props back. */
	stand?(): void;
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
		extra = [],
		dressing = dressCity(layout, { lowPower }),
		signals = false,
		owners
	}: {
		lowPower: boolean;
		look: CityLook;
		/**
		 * Signals still running (#2406): the traffic signals
		 * take the char channel too, for their lens's aspect (core/city/signals).
		 */
		signals?: boolean;
		/** Placed beside the dressing: the evacuation's jam cars (#336), the checkpoints (#1211). */
		extra?: readonly Placement[];
		/**
		 * The street's dressing, if already made (core/city/simCity, #835): the
		 * same objects the world's boxes came from, so a prop and its box are one.
		 */
		dressing?: readonly Placement[];
		/** Which building each placed prop belongs to (#3775): a fallen building takes its own. */
		owners?: ReadonlyMap<Placement, number>;
	}
): CityProps {
	const root = new Mesh('City props', scene);
	root.renderingGroupId = WORLD_GROUP;
	root.isPickable = false;
	// The paper lanterns hung under the shotengai's awnings (#1056), off the
	// ground and out of the dressing's rules: not on low power, where the
	// pavement's small things are left out too.
	const lanterns = lowPower || layout.oldProps ? [] : hungLanterns(layout);
	const placements =
		extra.length || lanterns.length ? [...dressing, ...extra, ...lanterns] : dressing;
	const kitsUsed = new Set<KitId>();
	for (const p of placements) kitsUsed.add(p.item.split('/')[0] as KitId);
	// Each River City car's rubble (#1044), where it stands, hidden until the car blows;
	// and each breaking prop's heap (#1210), hidden until it breaks. Keyed by what is drawn.
	const carOf = new Map<Placement, Placement>(brokenHeaps(placements));
	for (const p of placements)
		if (p.item.startsWith('rivercars/') && isCar(p.item))
			carOf.set({ ...p, item: rubbleFor(p.x, p.z) }, p);
	// What hangs on a building or stands in it (#3407, a ruin's vines; #4410, its
	// forklift): the items on each, the buildings sinking now with how far, and
	// those that are rubble.
	const hangers = new Map<number, Set<ItemRef>>();
	for (const p of placements)
		if (p.hungOn !== undefined)
			hangers.set(p.hungOn, (hangers.get(p.hungOn) ?? new Set<ItemRef>()).add(p.item));
	const sinking = new Map<number, { dx: number; dy: number; dz: number }>();
	const settled = new Set<number>();
	const sinkPoser: Poser = (p, out, at) => {
		const by = p.hungOn === undefined ? undefined : sinking.get(p.hungOn);
		if (!by) return false;
		placementMatrix(out, at, p);
		out[at * 16 + 12]! += by.dx;
		out[at * 16 + 13]! += by.dy;
		out[at * 16 + 14]! += by.dz;
		return true;
	};
	let gone: ((car: Placement) => boolean) | null = null;
	let cleared: ((car: Placement) => boolean) | null = null;
	// Props mounted on or beside a building (#3775): read through the shared attachment record (#1762).
	const byBuilding = new Map<number, Set<ItemRef>>();
	const ownedItems = new Set<ItemRef>();
	if (owners)
		for (const [p, b] of owners) {
			ownedItems.add(p.item);
			let items = byBuilding.get(b);
			if (!items) byBuilding.set(b, (items = new Set()));
			items.add(p.item);
		}
	const hiddenItems = new Set<ItemRef>();
	const attachments = attachmentsOf(layout);
	if (ownedItems.size) attachments.reset();
	let seenVersion = attachments.version;
	// A car's rubble shows once it is gone, never once it is cleared (#1129).
	const hider: Hider = (p) => {
		if (p.hungOn !== undefined && settled.has(p.hungOn)) return true;
		const car = carOf.get(p);
		if (car) return !gone?.(car) || !!cleared?.(car);
		const owner = owners?.get(p);
		if (owner !== undefined && attachments.hasFallen(owner)) return true;
		return !!gone?.(p) || !!cleared?.(p);
	};

	let set: InstanceSet | null = null;
	let poser: Poser | null = null;
	let swing: Poser | null = null;
	// The breakables' pose first, then the lanterns' swing (#1056), then a falling
	// building's sink (#3407): one poser for the set.
	const posing = (): Poser | null => {
		const all = [poser, swing, hangers.size ? sinkPoser : null].filter((q) => q !== null);
		if (all.length < 2) return all[0] ?? null;
		return (p, out, at) => all.some((q) => q(p, out, at));
	};
	let charrer: Charrer | null = null;
	let hazard: Hazard | null = null;
	let nudge: Nudge | null = null;
	// City lights (#2443): the light under each lamp, out when the lamp is broken or its power cut.
	const scratch = new Float32Array(16);
	const pools = look.lights?.pool
		? createLampPools(
				scene,
				layout,
				placements.filter((p) => isStreetLamp(p.item)),
				look,
				look.lights.pool,
				(p) => !hider(p) && (charrer?.(p) ?? 0) > -0.5 && !poser?.(p, scratch, 0)
			)
		: null;
	if (pools) pools.mesh.parent = root;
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
			// A pack lamp's farthest copy (#1045): the T-lamp's lit head alone.
			sources.set(LAMP_HEAD, proceduralSource(scene, LAMP_HEAD, lampHeadGeometry()));
			if (carOf.size)
				for (const item of CAR_RUBBLE)
					sources.set(item, proceduralSource(scene, item, rubbleGeometry(item)));
			set = new InstanceSet(
				scene,
				sources,
				carOf.size ? [...placements, ...carOf.keys()] : placements,
				{
					name: 'City props',
					look,
					parent: root,
					shaded: true,
					reach: (item) => reachOf(item, lowPower),
					standIns: (item) => standInsOf(item, lowPower),
					// Trees burn (#480); a street lamp's power is cut (#1055, the same channel below zero);
					// a car is wrecked (#1335, the same channel: its char, its wheels and glass).
					// A traffic signal's lens (#2406, the same channel below -1).
					charrable: (item) =>
						isTreeItem(item) || isStreetLamp(item) || isCarItem(item) || (signals && isSignal(item))
				}
			);
			set.setPoser(posing());
			set.setCharrer(charrer);
			set.setHazard(hazard);
			set.setNudge(nudge);
			set.setHider(hider);
			const eye = new Vector3();
			observer = scene.onBeforeRenderObservable.add(() => {
				const camera = scene.activeCamera;
				if (!camera || !set) return;
				eye.copyFrom(camera.globalPosition);
				set.setEye(eye);
				if (Vector3.DistanceSquared(eye, gathered) > REGATHER * REGATHER) {
					gathered.copyFrom(eye);
					seenVersion = attachments.version;
					if (attachments.hasAnyFallen) for (const item of ownedItems) hiddenItems.add(item);
					set.updateFixed(eye);
				} else if (ownedItems.size && attachments.version !== seenVersion) {
					seenVersion = attachments.version;
					for (const item of ownedItems) hiddenItems.add(item);
					set.updateFixed(gathered, ownedItems);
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
	const refresh = (items: ReadonlySet<ItemRef>) => {
		if (pools && [...items].some(isStreetLamp)) pools.update();
		if (set && Number.isFinite(gathered.x)) set.updateFixed(gathered, items);
	};
	return {
		root,
		placements,
		ready,
		setPoser(next) {
			poser = next;
			set?.setPoser(posing());
		},
		setSwing(next) {
			swing = next;
			set?.setPoser(posing());
		},
		setCharrer(next) {
			charrer = next;
			set?.setCharrer(next);
		},
		setHazard(next) {
			hazard = next;
			set?.setHazard(next);
		},
		setNudge(next) {
			nudge = next;
			set?.setNudge(next);
		},
		setGone(next) {
			gone = next;
		},
		setCleared(next) {
			cleared = next;
		},
		rubbleOf(car) {
			if (brokenOf(car.item)) return brokenOf(car.item);
			return car.item.startsWith('rivercars/') && isCar(car.item) ? rubbleFor(car.x, car.z) : null;
		},
		refresh,
		hung: {
			fell(id) {
				if (hangers.has(id) && !settled.has(id)) sinking.set(id, { dx: 0, dy: 0, dz: 0 });
			},
			move(id, dx, dy, dz) {
				if (!sinking.has(id)) return;
				sinking.set(id, { dx, dy, dz });
				refresh(hangers.get(id)!);
			},
			settle(id) {
				const items = hangers.get(id);
				if (!items || settled.has(id)) return;
				sinking.delete(id);
				settled.add(id);
				refresh(items);
			},
			reset() {
				const items = new Set(
					[...sinking.keys(), ...settled].flatMap((id) => [...hangers.get(id)!])
				);
				if (!items.size) return;
				sinking.clear();
				settled.clear();
				refresh(items);
			}
		},
		holdSettle(load) {
			holds.push(load);
		},
		fell(id) {
			if (!ownedItems.size) return;
			attachments.fell(id);
			seenVersion = attachments.version;
			const items = byBuilding.get(id);
			if (!items) return;
			for (const item of items) hiddenItems.add(item);
			if (set && Number.isFinite(gathered.x)) set.updateFixed(gathered, items);
		},
		stand() {
			if (!ownedItems.size) return;
			attachments.reset();
			seenVersion = attachments.version;
			if (!hiddenItems.size) return;
			const items = new Set(hiddenItems);
			hiddenItems.clear();
			if (set && Number.isFinite(gathered.x)) set.updateFixed(gathered, items);
		},
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			set?.dispose();
			pools?.dispose();
			root.dispose();
		}
	};
}
