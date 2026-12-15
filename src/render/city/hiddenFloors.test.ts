// No kit item's floors fight (#1515): every item of every committed kit, as
// kitView loads it (cutHiddenFloors), has no two floor faces facing the same way
// within a centimetre of each other over the same ground. Without the cut the
// parking garage's decks, the flats' floor tiles and rugs, and a dozen others
// fail (the second test keeps that so: a cut that stopped cutting would pass
// the first by finding nothing to check).
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { beforeAll, describe, expect, it } from 'vitest';
import { bakedGlb, shipsModel } from '../../core/city/kitMeshes.checks';
import { KIT_IDS, type KitId } from '../../core/city/kits';
import { coplanarOverlaps } from './coplanar';
import { cutHiddenFloors, cutSeatPlane, HIDDEN_FLOOR } from './hiddenFloors';

/** Each item's primitives as triangles in the pack's frame (glTF: anticlockwise is the front). */
async function kitPrimitives(id: KitId): Promise<Map<string, Float32Array[]>> {
	const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
		'draco3d.decoder': await draco3d.createDecoderModule()
	});
	const doc = await io.readBinary(await bakedGlb(id));
	const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
	const out = new Map<string, Float32Array[]>();
	for (const top of scene.listChildren()) {
		const prims: Float32Array[] = [];
		const walk = (n: Node) => {
			const mesh = n.getMesh();
			if (mesh) {
				const w = n.getWorldMatrix();
				for (const p of mesh.listPrimitives()) {
					if (p.getMode() !== 4) continue;
					const pos = p.getAttribute('POSITION')!;
					const idx = p.getIndices();
					const count = idx ? idx.getCount() : pos.getCount();
					const tris = new Float32Array(count * 3);
					const v = [0, 0, 0];
					for (let i = 0; i < count; i++) {
						pos.getElement(idx ? idx.getScalar(i) : i, v);
						tris[i * 3] = w[0] * v[0]! + w[4] * v[1]! + w[8] * v[2]! + w[12];
						tris[i * 3 + 1] = w[1] * v[0]! + w[5] * v[1]! + w[9] * v[2]! + w[13];
						tris[i * 3 + 2] = w[2] * v[0]! + w[6] * v[1]! + w[10] * v[2]! + w[14];
					}
					prims.push(tris);
				}
			}
			for (const c of n.listChildren()) walk(c);
		};
		walk(top);
		out.set(`${id}/${top.getName()}`, prims);
	}
	return out;
}

/** The floor faces of `tris` (indexed by `idx`) that fight: same facing, within the gap, overlapping. */
function fights(tris: ArrayLike<number>, idx: ArrayLike<number>) {
	const pos: number[] = [];
	const ix: number[] = [];
	for (let t = 0; t < idx.length; t += 3) {
		const p = [0, 1, 2].map((k) => [0, 1, 2].map((c) => tris[idx[t + k]! * 3 + c]!));
		const [a, b, c] = p as [number[], number[], number[]];
		const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
		const w = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
		const ny = u[2]! * w[0]! - u[0]! * w[2]!;
		const len = Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, ny, u[0]! * w[1]! - u[1]! * w[0]!);
		if (len < 1e-9 || ny / len < HIDDEN_FLOOR.up) continue;
		ix.push(pos.length / 3, pos.length / 3 + 1, pos.length / 3 + 2);
		pos.push(...a, ...b, ...c);
	}
	// A square centimetre and up: what a pixel of fight is from a step away.
	return coplanarOverlaps(pos, ix, {
		gap: HIDDEN_FLOOR.gap,
		minArea: 1e-4,
		limit: 5,
		pad: HIDDEN_FLOOR.gap
	});
}

const items = new Map<string, Float32Array[]>();
beforeAll(async () => {
	for (const id of KIT_IDS) {
		if (!shipsModel(id)) continue;
		for (const [ref, prims] of await kitPrimitives(id)) items.set(ref, prims);
	}
}, 120_000);

const range = (n: number) => Uint32Array.from({ length: n }, (_, i) => i);

describe('kit floors do not fight (#1515)', () => {
	it('every item of every kit, as loaded: no two floor faces within 1 cm over the same ground', () => {
		expect(items.size).toBeGreaterThan(300);
		const bad: string[] = [];
		for (const [ref, prims] of items)
			for (const tris of prims) {
				const cut = cutHiddenFloors(tris, range(tris.length / 3));
				const found = fights(cut.positions, cut.indices);
				if (found.length)
					bad.push(
						`${ref}: ${found.length} at ${found[0]!.at.map((v) => v.toFixed(3)).join(', ')} (${found[0]!.area.toFixed(4)} m²)`
					);
			}
		expect(bad).toEqual([]);
	});

	it('the cut finds what fought: the garage’s decks, the flats’ floor tiles and rugs', () => {
		const fought = (ref: string) =>
			items.get(ref)!.some((tris) => fights(tris, range(tris.length / 3)).length > 0);
		for (const ref of [
			'prefabs/parking_garage',
			'rooms/floor-wood',
			'rooms/floor-tiles',
			'rooms/rug'
		])
			expect(fought(ref), ref).toBe(true);
	});

	it('cuts only the hidden part: the floor still covers what it covered', () => {
		// A 2 m square floor and a stripe 6 mm over it, as the garage's bay lines.
		const sq = (x0: number, z0: number, x1: number, z1: number, y: number) => [
			[x0, y, z0, x0, y, z1, x1, y, z1],
			[x0, y, z0, x1, y, z1, x1, y, z0]
		];
		// Facing up: (b - a) x (c - a) points along +y.
		const tris = [...sq(0, 0, 2, 2, 0), ...sq(0.5, 0.9, 1.5, 1.1, 0.006)].flat();
		const area = (pos: Float32Array, idx: Uint32Array, y: number) => {
			let s = 0;
			for (let t = 0; t < idx.length; t += 3) {
				const p = [0, 1, 2].map((k) => idx[t + k]! * 3);
				if (p.some((i) => Math.abs(pos[i + 1]! - y) > 1e-4)) continue;
				const [a, b, c] = p.map((i) => [pos[i]!, pos[i + 2]!]) as [number[], number[], number[]];
				s += ((b[0]! - a[0]!) * (c[1]! - a[1]!) - (c[0]! - a[0]!) * (b[1]! - a[1]!)) / 2;
			}
			return s;
		};
		const pos = Float32Array.from(tris);
		const idx = range(tris.length / 3);
		expect(fights(pos, idx).length).toBeGreaterThan(0);
		const cut = cutHiddenFloors(pos, idx);
		expect(fights(cut.positions, cut.indices)).toEqual([]);
		// The floor less the stripe, facing the way it did (signed area kept); the stripe whole.
		expect(Math.abs(area(cut.positions, cut.indices, 0))).toBeCloseTo(4 - 0.2, 4);
		expect(Math.sign(area(cut.positions, cut.indices, 0))).toBe(Math.sign(area(pos, idx, 0)));
		expect(Math.abs(area(cut.positions, cut.indices, 0.006))).toBeCloseTo(0.2, 4);
	});
	it('a seated model loses only its base in the pavement’s plane past the opening (after #1500)', () => {
		const sq = (x0: number, z0: number, x1: number, z1: number, y: number) => [
			[x0, y, z0, x0, y, z1, x1, y, z1],
			[x0, y, z0, x1, y, z1, x1, y, z0]
		];
		// A 4 x 2 m floor at the seat (y 0.1), the paving opened under 3 x 2 m of it; a step 0.3 m up, untouched.
		const tris = [...sq(0, 0, 4, 2, 0.1), ...sq(0, 0, 1, 1, 0.4)].flat();
		const plan = (pos: Float32Array, idx: Uint32Array, y: number) => {
			let s = 0;
			for (let t = 0; t < idx.length; t += 3) {
				const p = [0, 1, 2].map((k) => idx[t + k]! * 3);
				if (p.some((i) => Math.abs(pos[i + 1]! - y) > 1e-4)) continue;
				const [a, b, c] = p.map((i) => [pos[i]!, pos[i + 2]!]) as [number[], number[], number[]];
				s += Math.abs((b[0]! - a[0]!) * (c[1]! - a[1]!) - (c[0]! - a[0]!) * (b[1]! - a[1]!)) / 2;
			}
			return s;
		};
		const pos = Float32Array.from(tris);
		const idx = range(tris.length / 3);
		const open = cutSeatPlane(pos, idx, { y: 0.1, open: { x0: 0, x1: 3, z0: 0, z1: 2 } });
		expect(plan(open.positions, open.indices, 0.1)).toBeCloseTo(6, 4);
		expect(plan(open.positions, open.indices, 0.4)).toBeCloseTo(1, 4);
		// No opening (a model with no floor of its own): all of it in that plane goes.
		const none = cutSeatPlane(pos, idx, { y: 0.1 });
		expect(plan(none.positions, none.indices, 0.1)).toBe(0);
		expect(plan(none.positions, none.indices, 0.4)).toBeCloseTo(1, 4);
	});
});
