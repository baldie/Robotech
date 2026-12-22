// Every kit item drawn has a mesh (#1332): the checks behind kitMeshes.test.ts.
// Opens each committed baked kit (public/assets/kits/<id>/scene.glb, or a
// sealed kit's blob in public/assets/sealed/, opened in memory as the game
// does), reads each item's triangles and bounds as render/city/kitView takes
// them (the nodes under the scene's root, every primitive of each with its
// children), and gathers what the city's placers emit, so a test can hold
// every placement to an item with triangles in its kit and, for the pieces the
// pack lays along their own +x, to where it is drawn: in Babylon's frame, the
// pack's x negated (kitView vertexData).
//
// Not a test file itself; reads the repo's public/ (no LFS: what the build ships).
import { existsSync, readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unseal } from '../sealed';
import { withDepots } from '../depot/depots';
import { shelvesOf } from '../onfoot/shelfGoods';
import { cityWorld } from '../world/city';
import { alleyPlacements, alleys } from './alleys';
import { bunkerDress, bunkerDressSeed } from './bunkerDress';
import { checkpointPlacements, checkpointsIn } from './checkpoints';
import { depotStores } from './depotStores';
import { dressCity, type Placement } from './dressing';
import { evacuate } from './evacuation';
import { goodsPlacements } from './evacuationGoods';
import { furnishInterior } from './furnish';
import { holdDress } from './holdDress';
import { holdJoin, holdJoinPlacements } from './holdJoin';
import { interiorFor } from './interior';
import { KIT_IDS, PROCEDURAL_ITEMS, SEALED_KITS, type ItemRef, type KitId } from './kits';
import { hungLanterns } from './lanterns';
import { macrossCity } from './levels';
import { pickHullEdge } from './pick';
import { cityRelief } from './relief';
import { roofPlant } from './roofPlant';
import { shopFitOf } from './shopFit';
import { cityTowers } from './towerRelief';

const PUBLIC = resolve(fileURLToPath(import.meta.url), '../../../../public/assets');

/** One item of a baked kit, as the game loads it. */
export interface BakedItem {
	readonly triangles: number;
	/** Bounds of its vertices in the pack's (glTF) frame, the node's own transform applied; null with none. */
	readonly min: readonly [number, number, number] | null;
	readonly max: readonly [number, number, number] | null;
	/** The node's own scale has no zero in it (a zero-scale node draws nothing). */
	readonly scaled: boolean;
}

interface GltfNode {
	name?: string;
	mesh?: number;
	children?: number[];
	scale?: number[];
	translation?: number[];
	rotation?: number[];
	matrix?: number[];
}
interface Gltf {
	scenes: { nodes: number[] }[];
	scene?: number;
	nodes: GltfNode[];
	meshes: {
		primitives: { attributes: { POSITION?: number }; indices?: number; mode?: number }[];
	}[];
	accessors: { count: number; min?: number[]; max?: number[] }[];
}

/** The JSON chunk of a GLB. */
function gltfOf(glb: Uint8Array): Gltf {
	const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
	if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb');
	const length = dv.getUint32(12, true);
	return JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length))) as Gltf;
}

/** A kit's GLB bytes, as committed: a sealed kit's blob opened in memory. */
export async function bakedGlb(id: KitId): Promise<Uint8Array> {
	if (SEALED_KITS.includes(id)) {
		const blob = new Uint8Array(readFileSync(join(PUBLIC, 'sealed', id, 'model.bin')));
		return unseal(blob, id);
	}
	return new Uint8Array(readFileSync(join(PUBLIC, 'kits', id, 'scene.glb')));
}

/** Whether a kit ships a model at all (a kit's folder holds its glb or its sealed blob). */
export const shipsModel = (id: KitId): boolean =>
	existsSync(join(PUBLIC, 'sealed', id, 'model.bin')) ||
	existsSync(join(PUBLIC, 'kits', id, 'scene.glb'));

/** Each item of the kit by its ref: the scene's top nodes, as kitView names them. */
export async function bakedItems(id: KitId): Promise<Map<ItemRef, BakedItem>> {
	const j = gltfOf(await bakedGlb(id));
	const out = new Map<ItemRef, BakedItem>();
	const roots = j.scenes[j.scene ?? 0]!.nodes;
	for (const r of roots) {
		const node = j.nodes[r]!;
		let triangles = 0;
		let min: [number, number, number] | null = null;
		let max: [number, number, number] | null = null;
		const walk = (n: GltfNode) => {
			if (n.mesh !== undefined)
				for (const p of j.meshes[n.mesh]!.primitives) {
					// Triangles only (mode 4, the default), indexed: kitView's vertexData drops the rest.
					if ((p.mode ?? 4) !== 4 || p.indices === undefined || p.attributes.POSITION === undefined)
						continue;
					triangles += Math.floor(j.accessors[p.indices]!.count / 3);
					const a = j.accessors[p.attributes.POSITION]!;
					if (a.min && a.max) {
						min = min
							? (min.map((v, k) => Math.min(v, a.min![k]!)) as [number, number, number])
							: (a.min.slice(0, 3) as [number, number, number]);
						max = max
							? (max.map((v, k) => Math.max(v, a.max![k]!)) as [number, number, number])
							: (a.max.slice(0, 3) as [number, number, number]);
					}
				}
			for (const c of n.children ?? []) walk(j.nodes[c]!);
		};
		walk(node);
		const scaled = !node.scale || node.scale.every((s) => s !== 0);
		out.set(`${id}/${node.name ?? ''}` as ItemRef, { triangles, min, max, scaled });
	}
	return out;
}

/** Every committed kit's items. */
export async function allBakedItems(): Promise<Map<ItemRef, BakedItem>> {
	const out = new Map<ItemRef, BakedItem>();
	for (const id of KIT_IDS) {
		if (!shipsModel(id)) continue;
		for (const [ref, item] of await bakedItems(id)) out.set(ref, item);
	}
	return out;
}

/**
 * A placement's corners in the world as kitView draws it: the item's pack
 * bounds with x negated (Babylon's frame), scaled, stretched, tall, tipped
 * about its own x, turned by its yaw, lifted and moved (instanceMatrix).
 */
export function drawnCorners(
	p: Placement,
	item: Pick<BakedItem, 'min' | 'max'>
): [number, number, number][] {
	if (!item.min || !item.max) return [];
	const xs = [-item.max[0], -item.min[0]];
	const ct = Math.cos(p.tip ?? 0),
		st = Math.sin(p.tip ?? 0);
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	const out: [number, number, number][] = [];
	for (const x of xs)
		for (const y of [item.min[1], item.max[1]])
			for (const z of [item.min[2], item.max[2]]) {
				const lx = x * p.scale * (p.stretch ?? 1);
				const yy = y * (p.tall ?? 1);
				// Tipped about its own x (instanceMatrix): +y toward +z.
				const ly = (yy * ct - z * st) * p.scale;
				const lz = (yy * st + z * ct) * p.scale;
				out.push([p.x + c * lx + s * lz, p.y + (p.rise ?? 0) + ly, p.z - s * lx + c * lz]);
			}
	return out;
}

export interface PlacerSample {
	/** Every `every`th building's inside is furnished, fitted and shelved; every bunker is dressed. */
	readonly every: number;
	/** With the placers that need the whole world built (the checkpoints) and the slow ones (the alleys). */
	readonly whole: boolean;
}

/**
 * What a city's placers emit, by placer: the street's dressing, the evacuation,
 * the depots' stores, the roof plant, the hold join, the facade and tower
 * relief, the lanterns, the bunkers' rooms and a sample of the insides; with
 * `whole`, the alleys and the checkpoints besides.
 */
export function placerItems(
	seed: number,
	{ every, whole }: PlacerSample
): Map<string, readonly Placement[]> {
	const by = new Map<string, readonly Placement[]>();
	const layout = withDepots(macrossCity(seed, { hull: pickHullEdge('') }));
	const dressing = dressCity(layout, { lowPower: false });
	const evac = evacuate(layout, { lowPower: false }, dressing);
	by.set('dressing', dressing);
	by.set('evacuation cars', evac.cars);
	by.set('evacuation goods', goodsPlacements(evac.things));
	by.set(
		'depot stores',
		depotStores(layout).map((s) => s.placement)
	);
	by.set(
		'roof plant',
		roofPlant(layout).pieces.map((p) => p.placement)
	);
	by.set('hold join', holdJoinPlacements(holdJoin(layout, holdDress(layout), { lowPower: false })));
	by.set(
		'relief',
		cityRelief(layout).map((p) => p.placement)
	);
	by.set(
		'towers',
		cityTowers(layout).map((p) => p.placement)
	);
	by.set('lanterns', hungLanterns(layout));
	const bunkers: Placement[] = [];
	const insides: Placement[] = [];
	layout.buildings.forEach((b, id) => {
		if (b.bunker)
			bunkers.push(...bunkerDress(b.bunker, bunkerDressSeed(layout.seed, id)).placements);
		if (id % every) return;
		const room = interiorFor(layout, id);
		insides.push(...furnishInterior(room));
		for (let k = 0; k < room.floors.length; k++)
			insides.push(...shopFitOf(room, k), ...shelvesOf(room, k), ...(room.floors[k]!.dress ?? []));
	});
	by.set('bunker rooms', bunkers);
	by.set('insides', insides);
	if (whole) {
		by.set('alleys', alleyPlacements(alleys(layout, [], { lowPower: false })));
		const world = cityWorld(layout, {
			extraCars: evac.cars,
			placements: dressing,
			stores: depotStores(layout)
		});
		by.set(
			'checkpoints',
			checkpointPlacements(checkpointsIn(world, { lowPower: false, driving: false }))
		);
	}
	return by;
}

const procedural = PROCEDURAL_ITEMS as Partial<Record<ItemRef, { triangles: number }>>;

/** Why an item would draw nothing, or null when it draws: built in code with triangles, or a baked node with them, scaled, of some size. */
export function blank(baked: ReadonlyMap<ItemRef, BakedItem>, item: ItemRef): string | null {
	const built = procedural[item];
	if (built) return built.triangles > 0 ? null : 'built with no triangles';
	const b = baked.get(item);
	if (!b) return 'no node of that name in its baked kit';
	if (b.triangles <= 0) return 'no triangles in its baked kit';
	if (!b.scaled) return 'a zero scale in its baked kit';
	if (!b.min || !b.max) return 'no bounds';
	const size = b.max.map((v, k) => v - b.min![k]!);
	// A flat mark has one axis of nothing; a point or a line draws nothing.
	if (size.filter((s) => s > 1e-4).length < 2) return `no size (${size.join(', ')})`;
	return null;
}

/** Every placement of every placer: an item that draws, at a scale, stretch and height above nothing. */
export function expectPlacersDraw(
	baked: ReadonlyMap<ItemRef, BakedItem>,
	by: ReadonlyMap<string, readonly Placement[]>
): void {
	const bad = new Set<string>();
	for (const [placer, list] of by) {
		expect(list.length, placer).toBeGreaterThan(0);
		for (const p of list) {
			const why = blank(baked, p.item);
			if (why) bad.add(`${placer}: ${p.item}: ${why}`);
			if (!(p.scale > 0) || !((p.stretch ?? 1) > 0) || !((p.tall ?? 1) > 0))
				bad.add(`${placer}: ${p.item}: scale ${p.scale}, stretch ${p.stretch}, tall ${p.tall}`);
		}
	}
	expect([...bad]).toEqual([]);
}
