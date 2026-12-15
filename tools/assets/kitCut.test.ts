import { Document } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { cutPrimitive } from './kit';

// A doorway cut through a model's walls at bake (#1381, KitItem.cuts): every
// triangle the box crosses is clipped to what lies outside it, so a wall built
// as one sheet round its windows still gets a clean opening of our size.

/** A wall 6 m along x, 4 m up, at z = 0, as two triangles, with a UV per corner. */
function wall() {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const pos = doc
		.createAccessor()
		.setType('VEC3')
		.setBuffer(buffer)
		.setArray(new Float32Array([0, 0, 0, 6, 0, 0, 6, 4, 0, 0, 4, 0]));
	const uv = doc
		.createAccessor()
		.setType('VEC2')
		.setBuffer(buffer)
		.setArray(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]));
	const idx = doc
		.createAccessor()
		.setType('SCALAR')
		.setBuffer(buffer)
		.setArray(new Uint32Array([0, 1, 2, 0, 2, 3]));
	return doc
		.createPrimitive()
		.setAttribute('POSITION', pos)
		.setAttribute('TEXCOORD_0', uv)
		.setIndices(idx);
}

/** Each triangle of `p` as its three corners. */
function triangles(p: ReturnType<typeof wall>): number[][][] {
	const pos = p.getAttribute('POSITION')!;
	const idx = p.getIndices()!;
	const out: number[][][] = [];
	for (let t = 0; t < idx.getCount(); t += 3)
		out.push([0, 1, 2].map((c) => pos.getElement(idx.getScalar(t + c), [] as number[])));
	return out;
}

const area = (t: number[][]) => {
	const [a, b, c] = t as [number[], number[], number[]];
	const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
	const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
	const n = [
		u[1]! * v[2]! - u[2]! * v[1]!,
		u[2]! * v[0]! - u[0]! * v[2]!,
		u[0]! * v[1]! - u[1]! * v[0]!
	];
	return Math.hypot(n[0]!, n[1]!, n[2]!) / 2;
};

describe('cutPrimitive (#1381, KitItem.cuts)', () => {
	const door = { min: [1.8, -0.01, -0.2], max: [4.2, 2.7, 0.2] } as const;

	it('cuts a doorway out of a wall that crosses it: the wall less the opening, nothing inside it', () => {
		const p = wall();
		expect(cutPrimitive(p, [door])).toBe(true);
		const tris = triangles(p);
		const total = tris.reduce((n, t) => n + area(t), 0);
		expect(total).toBeCloseTo(6 * 4 - 2.4 * 2.7, 6);
		// No piece left inside the opening: every triangle's middle is out of it.
		for (const t of tris) {
			const m = [0, 1].map((k) => (t[0]![k]! + t[1]![k]! + t[2]![k]!) / 3);
			const inside = m[0]! > 1.8 && m[0]! < 4.2 && m[1]! < 2.7;
			expect(inside).toBe(false);
		}
	});

	it('carries the other attributes across the cut, interpolated', () => {
		const p = wall();
		cutPrimitive(p, [door]);
		const pos = p.getAttribute('POSITION')!;
		const uv = p.getAttribute('TEXCOORD_0')!;
		expect(uv.getCount()).toBe(pos.getCount());
		for (let i = 0; i < pos.getCount(); i++) {
			const [x, y] = pos.getElement(i, [] as number[]) as [number, number];
			const [u, v] = uv.getElement(i, [] as number[]) as [number, number];
			expect(u).toBeCloseTo(x / 6, 5);
			expect(v).toBeCloseTo(y / 4, 5);
		}
	});

	it('leaves a triangle the box misses as it was', () => {
		const p = wall();
		expect(cutPrimitive(p, [{ min: [7, 0, -1], max: [8, 1, 1] }])).toBe(true);
		expect(triangles(p).length).toBe(2);
	});

	it('says so when nothing is left', () => {
		const p = wall();
		expect(cutPrimitive(p, [{ min: [-1, -1, -1], max: [7, 5, 1] }])).toBe(false);
	});
});

describe('the walk-in prefabs’ doorways (#1381)', () => {
	it('each walk-in model has one cut per street door, the opening its checks hold our door to', async () => {
		const { KITS, roomsCut } = await import('./kits');
		const { OPEN_PREFAB_IDS } = await import('../../src/core/city/kits');
		const { OPEN_PREFABS } = await import('../../src/core/city/prefabs');
		const { DOORWAYS } = await import('../../src/core/city/openPrefabs.checks');
		const kit = KITS.find((k) => k.id === 'openprefabs')!;
		for (const id of OPEN_PREFAB_IDS) {
			const item = kit.items.find((i) => i.id === id)!;
			const enter = OPEN_PREFABS[id].enter!;
			const ways = DOORWAYS[id];
			const s = enter.scale;
			expect(ways.length, id).toBe(enter.doors.length);
			// Its rooms' cut last, on every one (openRooms.test holds the model to it).
			const all = item.cuts ?? [];
			expect(all.at(-1), id).toEqual(roomsCut(id));
			const cuts = all.slice(0, -1);
			// A model whose own doorway already holds our door (the bank, the cafe) needs none.
			if (!cuts.length) continue;
			// Its doorways first, one per street door; anything else after.
			expect(cuts.length, id).toBeGreaterThanOrEqual(enter.doors.length);
			enter.doors.forEach((u, i) => {
				const c = cuts[i]!;
				const way = ways[i]!;
				// In the pack's frame, unscaled: its middle on the door, its sides and head the doorway's.
				expect(((c.min[0] + c.max[0]) / 2) * s, id).toBeCloseTo(u, 2);
				expect(c.min[0] * s, id).toBeCloseTo(way.x0, 2);
				expect(c.max[0] * s, id).toBeCloseTo(way.x1, 2);
				expect(c.max[1] * s, id).toBeCloseTo(way.y1, 2);
			});
		}
	});
});
