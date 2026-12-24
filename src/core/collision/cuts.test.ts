import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import type { Vec3 } from '../math';
import { boxFaces, facesOf, nearestOnCut } from './cuts';
import { floorBelow } from './floor';
import { box, pushOut, rayBox, rayBoxExit, sweep, type Box } from './proxy';
import { hullProxies } from './sdf1b';

const hull = hullProxies().open;
const center = { x: 10, y: -4, z: 7 };
const half = { x: 6, y: 5, z: 8 };
/** The same solid twice: a box with a slanted top (#793), and with that slant as a cut. */
const sloped: Box = { ...box(center, half), slope: { axis: 'x', sign: 1, drop: 4 } };
const k = 4 / 12;
const l = Math.hypot(k, 1);
const slanted: Box = {
	...box(center, half),
	cuts: [{ normal: { x: k / l, y: 1 / l, z: 0 }, offset: (half.y - 2) / l }]
};
/** And a box with its upright corners cut (#2111), as four cuts. */
const chamfered: Box = { ...box(center, half), chamfer: 3 };
const cornered: Box = {
	...box(center, half),
	cuts: [1, -1].flatMap((x) =>
		[1, -1].map((z) => ({
			normal: { x: x * Math.SQRT1_2, y: 0, z: z * Math.SQRT1_2 },
			offset: (half.x + half.z - 3) * Math.SQRT1_2
		}))
	)
};

const near = (rnd: () => number, reach: number): Vec3 => ({
	x: center.x + (rnd() * 2 - 1) * reach,
	y: center.y + (rnd() * 2 - 1) * reach,
	z: center.z + (rnd() * 2 - 1) * reach
});
const close = (a: Vec3, b: Vec3) => {
	expect(a.x).toBeCloseTo(b.x, 6);
	expect(a.y).toBeCloseTo(b.y, 6);
	expect(a.z).toBeCloseTo(b.z, 6);
};

describe.each([
	['a slanted top', slanted, sloped],
	['cut corners', cornered, chamfered]
])('a box cut by planes (#2878): %s', (_, cut, as) => {
	it('pushes a ball out as the shape it matches does', () => {
		const rnd = seeded(1);
		let met = 0;
		for (let i = 0; i < 2000; i++) {
			const p = near(rnd, 13);
			const a = pushOut([cut], p, 2);
			const b = pushOut([as], p, 2);
			expect(a === null).toBe(b === null);
			if (!a || !b) continue;
			met++;
			expect(a.depth).toBeCloseTo(b.depth, 6);
			// Deep inside, two faces can be as near as each other.
			if (a.depth < 2) close(a.position, b.position);
		}
		expect(met).toBeGreaterThan(200);
	});

	it('stops and passes the same rays', () => {
		const rnd = seeded(2);
		let hits = 0;
		for (let i = 0; i < 2000; i++) {
			const from = near(rnd, 20);
			const to = near(rnd, 8);
			const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
			const n = Math.hypot(d.x, d.y, d.z);
			const way = { x: d.x / n, y: d.y / n, z: d.z / n };
			const a = rayBox(cut, from, way, 60);
			const b = rayBox(as, from, way, 60);
			expect(a === null).toBe(b === null);
			if (a === null || b === null) continue;
			hits++;
			expect(a).toBeCloseTo(b, 6);
			const out = rayBoxExit(cut, from, way)!;
			const want = rayBoxExit(as, from, way)!;
			expect(out.distance).toBeCloseTo(want.distance, 6);
			close(out.normal, want.normal);
		}
		expect(hits).toBeGreaterThan(500);
	});
});

describe('a box cut by planes', () => {
	it('has its floor at the cut', () => {
		for (const x of [5, 8, 12, 15.5])
			expect(floorBelow([slanted], x, 50, 7)).toBeCloseTo(floorBelow([sloped], x, 50, 7), 9);
		expect(floorBelow([cornered], center.x + 5.9, 50, center.z + 7.9)).toBe(-Infinity);
		expect(floorBelow([cornered], center.x, 50, center.z)).toBeCloseTo(center.y + half.y, 9);
	});

	it('slides a ball along the slant', () => {
		const from = { x: 8, y: 12, z: 7 };
		const hit = sweep([slanted], from, { x: 8, y: -2, z: 7 }, 1);
		expect(hit.normal!.y).toBeGreaterThan(0.9);
		expect(hit.normal!.x).toBeGreaterThan(0.2);
	});

	it('has the faces its cuts leave, and a cut clear of it none', () => {
		expect(boxFaces(cornered)).toHaveLength(10);
		const clear: Box = {
			...box(center, half),
			cuts: [{ normal: { x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2 }, offset: 100 }]
		};
		expect(boxFaces(clear)).toHaveLength(6);
		// Cut away whole: nothing left, and nothing met.
		const gone: Box = {
			...box(center, half),
			cuts: [{ normal: { x: 0, y: 1, z: 0 }, offset: -9 }]
		};
		expect(boxFaces(gone)).toHaveLength(0);
		expect(pushOut([gone], center, 2)).toBeNull();
	});

	it('never finds itself where it is not, whatever its plates (#2878)', () => {
		// The SDF-1's own plates, whose boxes graze their corners: the nearest point is on the plate.
		const rnd = seeded(3);
		for (const b of hull) {
			const p = {
				x: (rnd() * 2 - 1) * (b.half.x + 5),
				y: (rnd() * 2 - 1) * (b.half.y + 5),
				z: (rnd() * 2 - 1) * (b.half.z + 5)
			};
			const { point } = nearestOnCut(b, p);
			if (!point) continue;
			expect(Math.abs(point.x)).toBeLessThan(b.half.x + 1e-3);
			expect(Math.abs(point.y)).toBeLessThan(b.half.y + 1e-3);
			expect(Math.abs(point.z)).toBeLessThan(b.half.z + 1e-3);
			for (const { normal: n, offset } of b.cuts ?? [])
				expect(n.x * point.x + n.y * point.y + n.z * point.z).toBeLessThan(offset + 1e-3);
		}
	});

	it('keeps one face of a plane given twice', () => {
		const planes = boxFaces(cornered);
		expect(facesOf([...planes, planes[0]!])).toHaveLength(planes.length);
	});
});
