// Where a footbridge meets a building (#1250): no two surfaces fight. Shared
// by bridgeJoin.test.ts (one seed's first few doors, in ci:fast) and
// bridgeJoin.sweep.test.ts (every door of several seeds), as #472 asks.
//
// Two ways a face there flickered or could:
// - it lies on the box the open door cuts out of the facade (core/city/doorCut):
//   the jambs on its sides, the deck on its floor, the lintel's underside on its
//   ceiling were cut on some pixels and drawn on others as the camera moved;
// - two faces of the walk (the deck, its rails, the door frame, the building's
//   wall, and the inside's floor, walls and reveals behind the doorway) lie in
//   one plane, facing one way, over the same ground (render/city/coplanar).
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { BRIDGE_DOOR } from '../../core/city/bridgeDoor';
import { FOOTBRIDGE_DECK } from '../../core/city/decks';
import { doorCutBox, type CutBox } from '../../core/city/doorCut';
import { interiorFor } from '../../core/city/interior';
import { macrossCity } from '../../core/city/levels';
import { storeyOpenings, type StoreyOpening } from '../../core/city/openings';
import { buildCity } from './build';
import { coplanarOverlaps } from './coplanar';
import type { Geo } from './geometry';
import { buildInterior } from './interior';

type V3 = readonly [number, number, number];
type Mesh = Pick<Geo, 'positions' | 'indices'>;

/** Closer than this (m) to a face of the cut counts as on it. */
const ON = 0.002;
/** Less than this (m²) on a face of the cut is a shared edge, not a face. */
const SPECK = 1e-4;

/** The opening as the facade's cut takes it (core/city/stream pickCuts passes its StreetDoor). */
function cutOf(o: StoreyOpening): CutBox {
	const a: [number, number] = o.axis === 'x' ? [o.at, o.a0] : [o.a0, o.at];
	const b: [number, number] = o.axis === 'x' ? [o.at, o.a1] : [o.a1, o.at];
	return doorCutBox({ a, b, y0: o.y0, y1: o.y1 });
}

/** The cut's own axes: along the wall, up, across it. */
function local(box: CutBox, p: V3): V3 {
	const dx = p[0] - box.center[0],
		dy = p[1] - box.center[1],
		dz = p[2] - box.center[2];
	const [ux, uz] = box.along;
	return [dx * ux + dz * uz, dy, -dx * uz + dz * ux];
}

/** Area of a 2D polygon. */
function area(poly: readonly (readonly [number, number])[]): number {
	let s = 0;
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i]!,
			b = poly[(i + 1) % poly.length]!;
		s += a[0] * b[1] - b[0] * a[1];
	}
	return Math.abs(s) / 2;
}

/** The polygon clipped to |x| <= hx and |y| <= hy. */
function clipRect(poly: [number, number][], hx: number, hy: number): [number, number][] {
	const edges: [number, number, number][] = [
		[1, 0, hx],
		[-1, 0, hx],
		[0, 1, hy],
		[0, -1, hy]
	];
	let out = poly;
	for (const [nx, ny, d] of edges) {
		const src = out;
		out = [];
		for (let i = 0; i < src.length; i++) {
			const p = src[i]!,
				q = src[(i + 1) % src.length]!;
			const sp = d - (nx * p[0] + ny * p[1]),
				sq = d - (nx * q[0] + ny * q[1]);
			if (sp >= 0) out.push(p);
			if (sp >= 0 !== sq >= 0) {
				const t = sp / (sp - sq);
				out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
			}
		}
		if (!out.length) break;
	}
	return out;
}

/**
 * The faces of `mesh` lying on a face of `box`, and how much of it each
 * covers: each one the shader would cut on some pixels and draw on others.
 */
export function onCut(mesh: Mesh, box: CutBox, tris: Iterable<number>): { at: V3; area: number }[] {
	const half = [box.halfWidth, box.halfHeight, box.halfDepth] as const;
	const p = mesh.positions,
		idx = mesh.indices;
	const out: { at: V3; area: number }[] = [];
	for (const t of tris) {
		const v = [0, 1, 2].map((k) => {
			const i = idx[t * 3 + k]! * 3;
			return [p[i]!, p[i + 1]!, p[i + 2]!] as V3;
		});
		const l = v.map((q) => local(box, q));
		for (let axis = 0; axis < 3; axis++)
			for (const side of [-1, 1]) {
				if (!l.every((q) => Math.abs(q[axis]! - side * half[axis]!) < ON)) continue;
				const [i, j] = [0, 1, 2].filter((k) => k !== axis) as [number, number];
				const flat = l.map((q) => [q[i]!, q[j]!] as [number, number]);
				const a = area(clipRect(flat, half[i]!, half[j]!));
				if (a > SPECK)
					out.push({ at: v[0]!.map((x) => Math.round(x * 100) / 100) as unknown as V3, area: a });
			}
	}
	return out;
}

/** Triangles of a mesh by 8 m cell of their first corner, to find those round a door. */
function cells(mesh: Mesh) {
	const map = new Map<string, number[]>();
	const p = mesh.positions,
		idx = mesh.indices;
	for (let t = 0; t < idx.length / 3; t++) {
		const i = idx[t * 3]! * 3;
		const key = `${Math.floor(p[i]! / 8)},${Math.floor(p[i + 2]! / 8)}`;
		let list = map.get(key);
		if (!list) map.set(key, (list = []));
		list.push(t);
	}
	return (x: number, z: number, r: number) => {
		const out: number[] = [];
		for (let cx = Math.floor((x - r) / 8); cx <= Math.floor((x + r) / 8); cx++)
			for (let cz = Math.floor((z - r) / 8); cz <= Math.floor((z + r) / 8); cz++)
				out.push(...(map.get(`${cx},${cz}`) ?? []));
		return out;
	};
}

/** The opening's middle, on its wall. */
function middle(o: StoreyOpening): [number, number] {
	const m = (o.a0 + o.a1) / 2;
	return o.axis === 'x' ? [o.at, m] : [m, o.at];
}

/**
 * Registers the checks over `seeds`, each seed's first `limit` bridge
 * openings (all of them by default).
 */
export function bridgeJoinChecks(seeds: readonly number[], limit = Infinity) {
	for (const seed of seeds) {
		it(`seed ${seed}: no face of the city lies on a bridge door's cut`, () => {
			const layout = macrossCity(seed);
			const city = buildCity({ ...layout, props: [], highway: null }, { lowPower: false });
			const near = city.tiles.map(cells);
			const opens = storeyOpenings(layout).slice(0, limit);
			expect(opens.length).toBeGreaterThan(0);
			const found: string[] = [];
			for (const o of opens) {
				const box = cutOf(o);
				const [x, z] = middle(o);
				city.tiles.forEach((tile, k) => {
					for (const f of onCut(tile, box, near[k]!(x, z, 10)))
						found.push(
							`door of bridge ${o.onto.index} at ${f.at.join(', ')}: ${f.area.toFixed(3)} m²`
						);
				});
			}
			expect(found).toEqual([]);
		});

		it(`seed ${seed}: no two faces fight where a bridge meets a building`, () => {
			const layout = macrossCity(seed);
			const city = buildCity({ ...layout, props: [], highway: null }, { lowPower: false });
			const near = city.tiles.map(cells);
			const opens = storeyOpenings(layout).slice(0, limit);
			const insides = new Map<number, ReturnType<typeof buildInterior>>();
			const found: string[] = [];
			for (const o of opens) {
				let inside = insides.get(o.building);
				if (!inside) {
					inside = buildInterior(interiorFor(layout, o.building), layout.buildings[o.building]!);
					insides.set(o.building, inside);
				}
				const [x, z] = middle(o);
				// The tiles and the inside at the join, merged into one list of triangles: across
				// the door and its frame, a metre and a half either side of the wall, from the
				// deck's underside to over the lintel.
				const reach = (o.a1 - o.a0) / 2 + BRIDGE_DOOR.jamb + 0.1;
				const close = (q: V3) => {
					const [along, off] = o.axis === 'x' ? [q[2] - z, q[0] - x] : [q[0] - x, q[2] - z];
					return (
						Math.abs(along) < reach &&
						Math.abs(off) < 1.5 &&
						q[1] > o.y0 - FOOTBRIDGE_DECK - 0.1 &&
						q[1] < o.y1 + BRIDGE_DOOR.lintel + 0.5
					);
				};
				const pos: number[] = [];
				const idx: number[] = [];
				const add = (mesh: Mesh, tris: Iterable<number>) => {
					const p = mesh.positions;
					for (const t of tris) {
						const v = [0, 1, 2].map((k) => mesh.indices[t * 3 + k]! * 3);
						if (!v.some((i) => close([p[i]!, p[i + 1]!, p[i + 2]!]))) continue;
						for (const i of v) {
							idx.push(pos.length / 3);
							pos.push(p[i]!, p[i + 1]!, p[i + 2]!);
						}
					}
				};
				city.tiles.forEach((tile, k) => add(tile, near[k]!(x, z, 10)));
				for (const mesh of [inside.solid, inside.glass])
					add(
						mesh,
						Array.from({ length: mesh.indices.length / 3 }, (_, t) => t)
					);
				for (const f of coplanarOverlaps(pos, idx, { limit: 5 }))
					found.push(
						`door of bridge ${o.onto.index} at ${f.at.map((v) => Math.round(v * 100) / 100).join(', ')}: ${f.area.toFixed(3)} m², ${(f.apart * 1000).toFixed(1)} mm apart, facing ${f.normal.map(Math.round).join(', ')}`
					);
			}
			expect(found).toEqual([]);
		});
	}
}
