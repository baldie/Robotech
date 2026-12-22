// The walk-in pre-built buildings' rooms are clear (#1381): read off the
// committed, sealed `openprefabs` model, no triangle of a walk-in building
// stands in its rooms, between its floor and its top ceiling, inside its outer
// walls, unless core gives it collision (a part of its prefab other than its
// body). Its floors, rooms, stair and furniture are the city's
// (core/city/interior), so a wall of the model's own left standing in them is
// a wall the pilot walks through, with the city's rooms planned across it.
import { readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { describe, expect, it } from 'vitest';
import { unseal } from '../../src/core/sealed';
import { OPEN_PREFAB_IDS } from '../../src/core/city/kits';
import { OPEN_PREFABS } from '../../src/core/city/prefabs';
import { OPEN_ROOMS } from './kits';

type V3 = readonly [number, number, number];
interface Box3 {
	min: V3;
	max: V3;
}

/** How far inside the rooms' faces (and over the floor, under the ceiling) a triangle counts (m): a cut's stub, 1 to 3 cm, never does. */
const TOLERANCE = 0.05;
/** Over the model's floor tiles (0.1 m) and the bake's cut (0.11 m), under our ground floor's top (core/city/interior GROUND, 0.3 m, 0.26 m in the flats' frame). */
const FLOOR = 0.15;
/** Area left in a building's rooms that counts as none (m²). */
const NONE = 0.01;

/** The area of triangle `t` inside `box` (Sutherland–Hodgman, plane by plane). */
function areaInside(t: readonly V3[], box: Box3): number {
	let poly: number[][] = t.map((v) => [...v]);
	for (let k = 0; k < 3 && poly.length >= 3; k++)
		for (const [v, keepBelow] of [
			[box.min[k]!, false],
			[box.max[k]!, true]
		] as const) {
			const next: number[][] = [];
			for (let i = 0; i < poly.length; i++) {
				const a = poly[i]!,
					b = poly[(i + 1) % poly.length]!;
				const ina = keepBelow ? a[k]! <= v : a[k]! >= v;
				const inb = keepBelow ? b[k]! <= v : b[k]! >= v;
				if (ina) next.push(a);
				if (ina !== inb) {
					const s = (v - a[k]!) / (b[k]! - a[k]!);
					next.push(a.map((x, j) => x + (b[j]! - x) * s));
				}
			}
			poly = next;
			if (poly.length < 3) return 0;
		}
	let area = 0;
	for (let i = 1; i + 1 < poly.length; i++) {
		const a = poly[0]!,
			b = poly[i]!,
			c = poly[i + 1]!;
		const u = [0, 1, 2].map((k) => b[k]! - a[k]!);
		const w = [0, 1, 2].map((k) => c[k]! - a[k]!);
		area +=
			Math.hypot(
				u[1]! * w[2]! - u[2]! * w[1]!,
				u[2]! * w[0]! - u[0]! * w[2]!,
				u[0]! * w[1]! - u[1]! * w[0]!
			) / 2;
	}
	return area;
}

describe('the walk-in buildings’ rooms, on the committed model (#1381)', () => {
	it('hold no wall, stair or anything else of the model’s own that core gives no collision', async () => {
		const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule()
		});
		const blob = new Uint8Array(await readFile('public/assets/sealed/openprefabs/model.bin'));
		const doc = await io.readBinary(await unseal(blob, 'openprefabs'));
		const nodes = doc.getRoot().listNodes();
		const left: string[] = [];
		for (const id of OPEN_PREFAB_IDS) {
			const r = OPEN_ROOMS[id];
			const prefab = OPEN_PREFABS[id];
			const s = prefab.enter!.scale;
			const rooms: Box3 = {
				min: [r.x0 + TOLERANCE, FLOOR, r.z0 + TOLERANCE],
				max: [r.x1 - TOLERANCE, r.ceiling - TOLERANCE, r.z1 - TOLERANCE]
			};
			// Its parts but its body, in the model's frame (unscaled): what stands in them is solid.
			const solid: Box3[] = prefab.parts.slice(0, -1).map((q) => ({
				min: [q.x0 / s, q.y0 / s, q.z0 / s],
				max: [q.x1 / s, q.y1 / s, q.z1 / s]
			}));
			// The near model only: its coarse copy (`.far`) is drawn from 180 m on, where no
			// one is inside, and its simplifier lets the walls' skins drift a little into it.
			for (const name of [id]) {
				const node = nodes.find((n) => n.getName() === name);
				expect(node, name).toBeDefined();
				let area = 0;
				const where = {
					min: [Infinity, Infinity, Infinity],
					max: [-Infinity, -Infinity, -Infinity]
				};
				for (const p of node!.getMesh()!.listPrimitives()) {
					const pos = p.getAttribute('POSITION')!;
					const idx = p.getIndices()!.getArray()!;
					for (let t = 0; t < idx.length; t += 3) {
						const tri = [0, 1, 2].map((c) => pos.getElement(idx[t + c]!, []) as unknown as V3);
						let a = areaInside(tri, rooms);
						if (a <= 0) continue;
						a -= Math.min(
							a,
							solid.reduce((n, b) => n + areaInside(tri, b), 0)
						);
						if (a <= 1e-6) continue;
						area += a;
						for (const v of tri)
							for (let k = 0; k < 3; k++) {
								where.min[k] = Math.min(where.min[k]!, v[k]!);
								where.max[k] = Math.max(where.max[k]!, v[k]!);
							}
					}
				}
				if (area > NONE)
					left.push(
						`${name}: ${area.toFixed(2)} m² in its rooms, ${where.min.map((v) => v.toFixed(2))} .. ${where.max.map((v) => v.toFixed(2))}`
					);
			}
		}
		expect(left).toEqual([]);
	});
});
