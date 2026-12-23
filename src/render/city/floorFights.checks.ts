// No floors fight where kits are laid (#1515): David saw floors from the new
// kits flicker. Every floor surface as the game draws it, over a spread of
// buildings in three cities (flats with their floor tiles and rugs, offices,
// shops, tall lobbies, the walk-in prefabs with `?prefabdoors=open`) and every
// pre-built model on the pavement: no two facing the same way within 1 cm of
// each other over the same ground, unless the coplanar rule (render/coplanar)
// orders them: a floor tile's material is pulled in front of the building's
// floor, a sheet of paper's in front of both.
//
// Floor surfaces: what faces up (or up a ramp) from 0.1 m under a storey's
// floor to 0.15 m over it, the ground's within 0.6 m of the street, and the kit pieces on them,
// each kit item cut as it loads (render/city/hiddenFloors). Two paper-thin
// pieces on each other (a sheet on a sheet) are litter, not a floor: left out,
// rugs excepted.
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { describe, expect, it } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import { hasFloors, interiorFor } from '../../core/city/interior';
import { bakedGlb, shipsModel } from '../../core/city/kitMeshes.checks';
import { kitOverlay, type ItemRef, type KitId } from '../../core/city/kits';
import type { CityLayout } from '../../core/city/layout';
import { prefabPlacements, seatPlaneOf } from '../../core/city/prefabs';
import { shopFitOf } from '../../core/city/shopFit';
import { cityLayout } from '../../core/city/simCity';
import { officeFloor } from '../../core/city/wreck';
import { overlayLayer } from '../coplanar';
import { buildCity } from './build';
import { coplanarOverlaps } from './coplanar';
import { cutHiddenFloors, cutSeatPlane, HIDDEN_FLOOR, restsFlat } from './hiddenFloors';
import { buildInterior } from './interior';
import { placementMatrix } from './kitFrame';

const GAP = 0.01;

/** Each kit item's floor faces, as kitView draws them (cut, then the pack's x negated), facing up by their corners' turn. */
interface KitFloor {
	readonly faces: number[];
	/** It rests a face on what it stands on: drawn pulled (kitView, hiddenFloors restsFlat). */
	readonly rests: boolean;
}
const kitFloors = new Map<KitId, Promise<Map<string, KitFloor>>>();
function floorsOf(kit: KitId): Promise<Map<string, KitFloor>> {
	let p = kitFloors.get(kit);
	if (!p) kitFloors.set(kit, (p = readFloors(kit)));
	return p;
}
async function readFloors(kit: KitId): Promise<Map<string, KitFloor>> {
	const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
		'draco3d.decoder': await draco3d.createDecoderModule()
	});
	const doc = await io.readBinary(await bakedGlb(kit));
	const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
	const out = new Map<string, KitFloor>();
	for (const top of scene.listChildren()) {
		const faces: number[] = [];
		const parts: { positions: Float32Array; indices: Uint32Array }[] = [];
		const seat = seatPlaneOf(`${kit}/${top.getName()}`);
		const walk = (n: Node) => {
			const mesh = n.getMesh();
			if (mesh) {
				const w = n.getWorldMatrix();
				for (const p of mesh.listPrimitives()) {
					if (p.getMode() !== 4) continue;
					const pos = p.getAttribute('POSITION')!;
					const idx = p.getIndices();
					const count = idx ? idx.getCount() : pos.getCount();
					const tris: number[] = [];
					const v = [0, 0, 0];
					for (let i = 0; i < count; i++) {
						pos.getElement(idx ? idx.getScalar(i) : i, v);
						tris.push(
							w[0] * v[0]! + w[4] * v[1]! + w[8] * v[2]! + w[12],
							w[1] * v[0]! + w[5] * v[1]! + w[9] * v[2]! + w[13],
							w[2] * v[0]! + w[6] * v[1]! + w[10] * v[2]! + w[14]
						);
					}
					const hidden = cutHiddenFloors(
						tris,
						Uint32Array.from({ length: count }, (_, i) => i)
					);
					// As kitView: a seated pre-built model's base cut where the pavement lies (pack frame here).
					const cut = seat ? cutSeatPlane(hidden.positions, hidden.indices, seat) : hidden;
					parts.push(cut);
					for (let t = 0; t < cut.indices.length; t += 3) {
						const c = [0, 1, 2].map((k) => {
							const i = cut.indices[t + k]! * 3;
							return [cut.positions[i]!, cut.positions[i + 1]!, cut.positions[i + 2]!];
						});
						// Up in the pack (anticlockwise front); drawn with x negated, so turned over.
						if (!isUp(c, 1)) continue;
						for (const k of [0, 2, 1]) faces.push(-c[k]![0]!, c[k]![1]!, c[k]![2]!);
					}
				}
			}
			for (const ch of n.listChildren()) walk(ch);
		};
		walk(top);
		out.set(`${kit}/${top.getName()}`, { faces, rests: restsFlat(parts) });
	}
	return out;
}

/** Is the face with corners `c` a floor, its front (its corners' turn times `sense`) up? */
function isUp(c: number[][], sense: 1 | -1): boolean {
	const [a, b, d] = c as [number[], number[], number[]];
	const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
	const w = [d[0]! - a[0]!, d[1]! - a[1]!, d[2]! - a[2]!];
	const ny = u[2]! * w[0]! - u[0]! * w[2]!;
	const len = Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, ny, u[0]! * w[1]! - u[1]! * w[0]!);
	return len > 1e-9 && (sense * ny) / len >= HIDDEN_FLOOR.up;
}

interface Soup {
	readonly p: number[];
	/** Each face's name and its layer in the coplanar rule (0: plain). */
	readonly who: { name: string; layer: number; flat: boolean; rug: boolean }[];
}

/** City geometry's floor faces where `keep` says (Babylon's: clockwise is the front). */
function addGeo(
	s: Soup,
	pos: ArrayLike<number>,
	idx: ArrayLike<number>,
	name: string,
	keep: (y: number) => boolean
) {
	for (let t = 0; t < idx.length; t += 3) {
		const c = [0, 1, 2].map((k) => [
			pos[idx[t + k]! * 3]!,
			pos[idx[t + k]! * 3 + 1]!,
			pos[idx[t + k]! * 3 + 2]!
		]);
		if (!isUp(c, -1) || !c.every((q) => keep(q[1]!))) continue;
		for (const k of [0, 2, 1]) s.p.push(...c[k]!);
		s.who.push({ name, layer: 0, flat: false, rug: false });
	}
}

const LAYER = { floor: overlayLayer('kitFloor'), flat: overlayLayer('kitFlat') };
const RUGS: ReadonlySet<string> = new Set(['rooms/rug', 'office/rug-wide', 'office/rug']);

async function addPlacements(s: Soup, list: readonly Placement[], keep: (y: number) => boolean) {
	const m = new Float32Array(16);
	for (const p of list) {
		const kit = p.item.split('/')[0] as KitId;
		if (!shipsModel(kit)) continue;
		const floor = (await floorsOf(kit)).get(p.item);
		if (!floor?.faces.length) continue;
		const faces = floor.faces;
		placementMatrix(m, 0, p);
		const overlay = kitOverlay(p.item as ItemRef) ?? (floor.rests ? 'flat' : null);
		const who = {
			name: p.item,
			layer: overlay ? LAYER[overlay] : 0,
			flat: overlay === 'flat',
			rug: RUGS.has(p.item)
		};
		for (let i = 0; i < faces.length; i += 9) {
			const c = [0, 3, 6].map((o) => {
				const x = faces[i + o]!,
					y = faces[i + o + 1]!,
					z = faces[i + o + 2]!;
				return [
					x * m[0]! + y * m[4]! + z * m[8]! + m[12]!,
					x * m[1]! + y * m[5]! + z * m[9]! + m[13]!,
					x * m[2]! + y * m[6]! + z * m[10]! + m[14]!
				];
			});
			// Turned past a floor (a piece knocked over): not a floor.
			if (!isUp(c, 1) || !c.every((q) => keep(q[1]!))) continue;
			for (const q of c) s.p.push(...q);
			s.who.push(who);
		}
	}
}

/** The pairs that fight: within the gap, overlapping, and the rule orders neither in front. */
function fights(s: Soup): string[] {
	const idx = Uint32Array.from({ length: s.p.length / 3 }, (_, i) => i);
	const found = coplanarOverlaps(s.p, idx, {
		gap: GAP,
		minArea: 1e-3,
		limit: Infinity,
		pad: GAP
	});
	const by = new Map<string, { n: number; area: number; at: string }>();
	for (const o of found) {
		const a = s.who[o.a]!,
			b = s.who[o.b]!;
		if (a.layer !== b.layer) continue;
		if (a.flat && b.flat && !(a.rug && b.rug)) continue;
		const key = [a.name, b.name].sort().join(' ~ ');
		const e = by.get(key) ?? { n: 0, area: 0, at: o.at.map((v) => v.toFixed(2)).join(', ') };
		e.n++;
		e.area += o.area;
		by.set(key, e);
	}
	return [...by].map(([k, e]) => `${k}: ${e.area.toFixed(2)} m² (${e.n}) at ${e.at}`);
}

/** The buildings to look inside: a few of each kind, and a spread. */
function sample(layout: CityLayout): number[] {
	const ids: number[] = [];
	const kinds: [string, (id: number) => boolean, number][] = [
		['home', (id) => !!interiorFor(layout, id).home, 3],
		['shop', (id) => interiorFor(layout, id).shop !== undefined, 2],
		['tall lobby', (id) => !!layout.buildings[id]!.tallLobby, 2],
		[
			'walk-in prefab',
			(id) => !!layout.buildings[id]!.prefab && hasFloors(interiorFor(layout, id)),
			2
		]
	];
	for (const [, is, n] of kinds) {
		let k = 0;
		for (let id = 0; id < layout.buildings.length && k < n; id++)
			if (!ids.includes(id) && is(id)) {
				ids.push(id);
				k++;
			}
	}
	for (let id = 0; id < layout.buildings.length; id += 97) if (!ids.includes(id)) ids.push(id);
	return ids;
}

/** Every floor of `cities` (seed, search), inside and out: floorFights.test.ts and its sweep. */
export function floorFightChecks(cities: readonly (readonly [number, string])[]) {
	describe.each(cities)('city %i%s', (seed, search) => {
		const layout = cityLayout(search, seed);

		it('inside: each sampled building’s floors, its tiles, rugs and what lies on them', async () => {
			const bad: string[] = [];
			const models = prefabPlacements(layout);
			for (const id of sample(layout)) {
				const b = layout.buildings[id]!;
				const inside = interiorFor(layout, id);
				if (!hasFloors(inside)) continue;
				const levels = inside.floors.map((f) => f.y);
				// A floor and what lies on it: not the tops of the partitions under the slab above.
				const nearFloor = (y: number) => levels.some((f) => y > f - 0.1 && y < f + 0.15);
				const s: Soup = { p: [], who: [] };
				const g = buildInterior(inside, b, { leaves: false });
				addGeo(s, g.solid.positions, g.solid.indices, 'the building’s floor', nearFloor);
				await addPlacements(
					s,
					models.filter((m) => m.building === id).map((m) => m.placement),
					nearFloor
				);
				for (let k = 0; k < inside.floors.length; k++)
					await addPlacements(
						s,
						[
							...officeFloor(inside, k, false),
							...shopFitOf(inside, k),
							...(inside.floors[k]!.dress ?? [])
						],
						nearFloor
					);
				for (const f of fights(s)) bad.push(`building ${id}: ${f}`);
			}
			expect(bad).toEqual([]);
		}, 120_000);

		it('outside: the pavement, the roads and every pre-built model on them', async () => {
			const geo = buildCity(layout, { lowPower: false });
			const s: Soup = { p: [], who: [] };
			const low = (y: number) => y < 0.6;
			for (const t of geo.tiles) addGeo(s, t.positions, t.indices, 'the ground', low);
			await addPlacements(
				s,
				prefabPlacements(layout).map((m) => m.placement),
				low
			);
			expect(fights(s)).toEqual([]);
		}, 120_000);
	});
}
