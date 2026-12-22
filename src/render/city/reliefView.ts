// Kit relief on the low-rise streets' walls (#1051, the city upgrade's slice 4,
// standard, David's verdict on #1252), drawn: core/city/relief says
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
// The towers' relief (#1052, core/city/towerRelief; standard, #1252)
// joins it: fins, bands and podium canopies gathered the same way over their
// own reach, and the crowns, a few hundred in a city, always offered to the
// set, which draws each within its 1,100 m (the skyline keeps them) and from
// every side (seen from above, a crown's far walls show too).
//
// Damage (#1291, the city upgrade's slice 6, standard since David's verdict on
// #1385; with the ruins off they go at the fall): the pieces read core/city/reliefRuin's pose for their
// building's ruin stage, charred, a third of the balconies and shopfronts
// hanging off the wall, rattling, then shuddering down with the shell and gone
// with the rubble; a torn shopfront is drawn as its rags (`relief/torn`); and
// a few of a fallen building's small pieces lie on its heap. Poses and swaps
// only: no new draw call past the rags' one, no collision.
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
	shopfrontsOf,
	type ReliefPiece
} from '../../core/city/relief';
import {
	reliefPose,
	RELIEF_RUIN,
	rubbleDebris,
	TORN,
	tornGeometry,
	tornPiece,
	type ReliefRuinState
} from '../../core/city/reliefRuin';
import { rubbleShape } from '../../core/city/ruin';
import { TOWER_RELIEF, towerSteps } from '../../core/city/towerRelief';
import { WORLD_GROUP } from '../groups';
import {
	InstanceSet,
	loadKit,
	placementMatrix,
	proceduralSource,
	type ItemSource,
	type KitItems
} from './kitView';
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
	/** Whether its pieces react to damage (#1291); false, they go at the fall as before. */
	readonly damage: boolean;
	/** Building `id` badly hurt (#1291): its pieces char and some hang. */
	wound(id: number): void;
	/** Building `id` rumbling (#1291): its pieces rattle. */
	rumble(id: number): void;
	/** Building `id` coming down: its pieces sink with it (#1291), or (damage off) go with it. */
	fell(id: number): void;
	/** Building `id` is rubble (#1291): its pieces are gone, a few lie on the heap, in `room` triangles at most. */
	settle(id: number, room?: number): void;
	/** Shopfronts torn (#1291), by their places in core/city/relief `shopfrontsOf`: drawn as their rags. */
	tore(shops: readonly number[]): void;
	/**
	 * Every frame (#1291): where each building is in its fall, read off the
	 * ruins; the pieces of one rattling or sinking are posed again.
	 */
	frame(state: (id: number) => ReliefRuinState | null): void;
	/** A new run: every building's pieces back. */
	reset(): void;
	/** Draw calls and triangles this frame. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

/** A procedural piece as an item: every corner trim (paint 1), so it takes its instance's tint. */
function boxSource(scene: Scene, item: keyof typeof RELIEF_BOXES | typeof TORN): ItemSource {
	const g = item === TORN ? tornGeometry() : reliefGeometry(item);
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
		damage = false
	}: {
		lowPower: boolean;
		/** The relief reacts to damage (#1291): on wherever the ruins are (`?ruins=off` without). */
		damage?: boolean;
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
	// Damage (#1291): the buildings hurt or coming down, the shopfronts torn and their rags,
	// the debris on the heaps, and the ruins' reader with this frame's reads.
	const hurt = new Set<number>();
	const moving = new Set<number>();
	const torn = new Set<ReliefPiece>();
	/** The run's torn shopfronts, by their places: kept, for any torn before the pieces are up. */
	const tornAt = new Set<number>();
	/** This view's own shopfronts, once up, in that order. */
	let shops: readonly ReliefPiece[] = [];
	const rags = new Map<Placement, ReliefPiece>();
	const ragOf = new Map<ReliefPiece, Placement>();
	const ragShop = new Map<Placement, ReliefPiece>();
	const byRag = (p: Placement): ReliefPiece => ragShop.get(p)!;
	const debris = new Map<Placement, ReliefPiece>();
	const debrisOf = new Map<number, Placement[]>();
	let read: ((id: number) => ReliefRuinState | null) | null = null;
	const reads = new Map<number, ReliefRuinState | null>();
	const stateOf = (id: number): ReliefRuinState | null => {
		if (!hurt.has(id) || !read) return null;
		if (!reads.has(id)) reads.set(id, read(id));
		return reads.get(id) ?? null;
	};
	const pieceOf = (p: Placement): ReliefPiece | undefined =>
		byPlacement.get(p) ?? rags.get(p) ?? debris.get(p);
	const cells = new Map<string, ReliefPiece[]>();
	const byBuilding = new Map<number, ReliefPiece[]>();
	const movingOnly = new Set<ItemRef>();
	const crowns: Placement[] = [];
	const gathered = new Vector3(Infinity, 0, 0);
	const eye = new Vector3();
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	const key = (cx: number, cz: number) => `${cx},${cz}`;
	const crownReach = reachOf(TOWER_RELIEF.crown, lowPower);
	const farthest = Math.max(
		reachOf(RELIEF.head, lowPower),
		reachOf(RELIEF.balcony, lowPower),
		reachOf('relief/shop-ramen', lowPower),
		reachOf(TOWER_RELIEF.fin, lowPower),
		reachOf(TOWER_RELIEF.band, lowPower),
		reachOf(TOWER_RELIEF.canopy, lowPower)
	);

	/** The pieces in the cells round `at`, within reach and its slack. */
	const nearby = (at: Vector3): Placement[] => {
		const r = farthest + GATHER_SLACK;
		const out: Placement[] = [...crowns];
		for (let cx = Math.floor((at.x - r) / CELL); cx <= Math.floor((at.x + r) / CELL); cx++)
			for (let cz = Math.floor((at.z - r) / CELL); cz <= Math.floor((at.z + r) / CELL); cz++)
				for (const p of cells.get(key(cx, cz)) ?? []) {
					out.push(p.placement);
					const rag = torn.has(p) ? ragOf.get(p) : undefined;
					if (rag) out.push(rag);
				}
		for (const list of debrisOf.values()) out.push(...list);
		return out;
	};

	const gather = (at: Vector3) => {
		if (!set) return;
		set.replace(nearby(at));
		set.updateFixed(at);
	};

	// The balcony and shopfronts' kit, for the low rise; the towers' pieces are all built here,
	// so a kit that fails to load takes only its own pieces with it.
	const kitLoad: Promise<KitItems> = loadKit(scene, 'relief').catch((error: unknown) => {
		console.warn(
			'Macross City: the relief kit did not load; its balconies and shopfronts go.',
			error
		);
		return new Map() as KitItems;
	});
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
			if (damage) sources.set(TORN, boxSource(scene, TORN));
			// A slice of buildings a task (#675's rule): the frame is never held up for it.
			let since = performance.now();
			for (const steps of [reliefSteps(layout), towerSteps(layout)])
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
			// The step's hits find the same shopfronts (#2425): laid here, never on the tick.
			shopfrontsOf(layout, all);
			shops = all.filter((p) => p.kind === 'shop');
			for (const i of tornAt) torn.add(shops[i]!);
			for (const p of all) {
				byPlacement.set(p.placement, p);
				const own = byBuilding.get(p.building);
				if (own) own.push(p);
				else byBuilding.set(p.building, [p]);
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
			// Each shopfront's rags (#1291), drawn only once it is torn.
			if (damage)
				for (const p of all) {
					if (p.kind !== 'shop') continue;
					const rag = tornPiece(p);
					rags.set(rag.placement, rag);
					ragOf.set(p, rag.placement);
					ragShop.set(rag.placement, p);
					if (!kinds.has(TORN)) kinds.set(TORN, rag.placement);
				}
			set = new InstanceSet(scene, sources, [...kinds.values()], {
				name: 'Facade relief',
				look,
				parent: root,
				shaded: true,
				reach: (item) => reachOf(item, lowPower),
				...(damage ? { charrable: () => true } : {})
			});
			// A torn shopfront's rags in its trim, sooted (#1291). Materials guess, behind the switch.
			set.setTinter((p) => {
				const rag = rags.get(p);
				if (rag) return rag.tint.map((v) => v * 0.55);
				return pieceOf(p)?.tint ?? null;
			});
			// Gone with its building; and a wall turned away from the eye uploads nothing.
			set.setHider((p) => {
				if (debris.has(p)) return false;
				const piece = pieceOf(p);
				if (!piece) return true;
				if (fallen.has(piece.building)) return true;
				if (damage) {
					if (rags.has(p) ? !torn.has(byRag(p)) : torn.has(piece)) return true;
					const state = stateOf(piece.building);
					if (state && reliefPose(layout.seed, piece, state).placement === null) return true;
				}
				return piece.kind !== 'crown' && !facesEye(piece, gathered, GATHER_SLACK);
			});
			if (damage) {
				// Posed by its building's stage (#1291): charred, hanging, rattling, sinking.
				set.setPoser((p, out, at) => {
					if (debris.has(p)) return false;
					const piece = pieceOf(p);
					if (!piece) return false;
					const state = stateOf(piece.building);
					if (!state) return false;
					const posed = reliefPose(layout.seed, piece, state).placement;
					if (!posed || posed === p) return false;
					placementMatrix(out, at, posed);
					return true;
				});
				set.setCharrer((p) => {
					if (debris.has(p)) return RELIEF_RUIN.char.fallen;
					const piece = pieceOf(p);
					return piece ? RELIEF_RUIN.char[stateOf(piece.building)?.stage ?? 'standing'] : 0;
				});
			}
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

	const refreshMoving = () => {
		if (!set || !Number.isFinite(gathered.x) || !moving.size) return;
		movingOnly.clear();
		const r = farthest + GATHER_SLACK;
		const minCx = Math.floor((gathered.x - r) / CELL);
		const maxCx = Math.floor((gathered.x + r) / CELL);
		const minCz = Math.floor((gathered.z - r) / CELL);
		const maxCz = Math.floor((gathered.z + r) / CELL);
		const crownR2 = (crownReach + GATHER_SLACK) ** 2;
		for (const id of moving) {
			const own = byBuilding.get(id);
			if (!own) continue;
			for (const p of own) {
				if (p.kind === 'crown') {
					const dx = p.placement.x - gathered.x;
					const dz = p.placement.z - gathered.z;
					if (dx * dx + dz * dz <= crownR2) movingOnly.add(p.placement.item);
					continue;
				}
				const cx = Math.floor(p.placement.x / CELL);
				const cz = Math.floor(p.placement.z / CELL);
				if (cx < minCx || cx > maxCx || cz < minCz || cz > maxCz) continue;
				movingOnly.add(p.placement.item);
				if (torn.has(p) && ragOf.has(p)) movingOnly.add(TORN);
			}
		}
		if (movingOnly.size) set.updateFixed(gathered, movingOnly);
	};

	return {
		root,
		ready,
		damage,
		pieces: () => all,
		wound(id) {
			if (!damage) return;
			hurt.add(id);
			reads.clear();
			refresh();
		},
		rumble(id) {
			if (!damage) return;
			hurt.add(id);
			moving.add(id);
		},
		fell(id) {
			if (damage) {
				hurt.add(id);
				moving.add(id);
				return;
			}
			if (fallen.has(id)) return;
			fallen.add(id);
			refresh();
		},
		settle(id, room) {
			if (!damage) return;
			moving.delete(id);
			hurt.add(id);
			// A few of its small pieces thrown onto its heap.
			if (!debrisOf.has(id)) {
				const own = byBuilding.get(id) ?? [];
				const list = rubbleDebris(layout, id, own, rubbleShape(layout, id), room);
				const pieces = new Map(own.map((p) => [p.placement.item, p] as const));
				for (const d of list) {
					const from = pieces.get(d.item);
					if (from) debris.set(d, { ...from, placement: d });
				}
				debrisOf.set(id, list);
			}
			reads.clear();
			refresh();
		},
		tore(places) {
			if (!damage || !places.length) return;
			for (const i of places) {
				tornAt.add(i);
				const shop = shops[i];
				if (shop) torn.add(shop);
			}
			refresh();
		},
		frame(state) {
			read = state;
			reads.clear();
			// Something rattling or sinking: only its item kinds posed again this frame (#2208).
			if (moving.size) refreshMoving();
		},
		reset() {
			const any = fallen.size || hurt.size || torn.size || debrisOf.size;
			fallen.clear();
			hurt.clear();
			moving.clear();
			torn.clear();
			tornAt.clear();
			debris.clear();
			debrisOf.clear();
			reads.clear();
			if (any) refresh();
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
