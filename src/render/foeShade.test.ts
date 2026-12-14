import { describe, expect, it } from 'vitest';
import { creaseNormals, pickFoeShade } from './foeShade';

const near = (a: ArrayLike<number>, b: readonly number[]) =>
	b.forEach((x, i) => expect(a[i]).toBeCloseTo(x, 4));

describe('pickFoeShade (#1256)', () => {
	it('is smooth unless the link kills it', () => {
		expect(pickFoeShade('')).toBe('smooth');
		expect(pickFoeShade('?foeshade=junk')).toBe('smooth');
		expect(pickFoeShade('?foeshade=Flat')).toBe('flat');
		expect(pickFoeShade('?foeshade=off')).toBe('flat');
	});

	it('Experimental > Intruder shading picks the others (#1419); the old podshade word still works', () => {
		expect(pickFoeShade('?foeshade=cel')).toBe('cel');
		expect(pickFoeShade('?foeshade=smooth')).toBe('smooth');
		expect(pickFoeShade('?podshade=cel')).toBe('cel');
		expect(pickFoeShade('?podshade=Flat')).toBe('flat');
		expect(pickFoeShade('?podshade=smooth')).toBe('smooth');
		expect(pickFoeShade('?podshade=junk')).toBe('smooth');
		expect(pickFoeShade('?podshade=cel&foeshade=flat')).toBe('flat');
	});
});

describe('creaseNormals (#1256)', () => {
	// Two unwelded triangles meeting along the z axis edge (x = 0), folded by `deg`.
	function fold(deg: number) {
		const t = (deg * Math.PI) / 180;
		const positions = [
			// left facet, in the y = 0 plane
			0,
			0,
			0,
			0,
			0,
			1,
			-1,
			0,
			0,
			// right facet, turned `deg` about the z axis
			0,
			0,
			0,
			Math.cos(t),
			Math.sin(t),
			0,
			0,
			0,
			1
		];
		return creaseNormals(positions, [0, 1, 2, 3, 4, 5], 50);
	}

	it('gives a flat facet its face normal, in glTF winding', () => {
		const n = fold(0);
		// (p2 - p1) x (p3 - p1) for these facets points down -y.
		for (let v = 0; v < 6; v++) near(n.subarray(v * 3, v * 3 + 3), [0, -1, 0]);
	});

	it('smooths across a shallow fold, at the shared corners only', () => {
		const n = fold(30);
		const half = (15 * Math.PI) / 180;
		// The edge's vertices (0, 1 and 3, 5) lean halfway between the facets.
		const mid = [Math.sin(half), -Math.cos(half), 0];
		near(n.subarray(0, 3), mid);
		near(n.subarray(3, 6), mid);
		near(n.subarray(9, 12), mid);
		// A vertex off the edge keeps its own facet's normal.
		near(n.subarray(6, 9), [0, -1, 0]);
	});

	it('keeps a sharp fold hard', () => {
		const n = fold(90);
		near(n.subarray(0, 3), [0, -1, 0]);
		near(n.subarray(9, 12), [1, 0, 0]);
	});
});

describe('creaseNormals, degenerate corners (#1256)', () => {
	it('never leaves a used vertex with a zero normal', () => {
		// The same triangle twice, once each way round: its vertices' faces cancel.
		const positions = [0, 0, 0, 1, 0, 0, 0, 0, 1];
		const n = creaseNormals(positions, [0, 1, 2, 0, 2, 1], 50);
		for (let v = 0; v < 3; v++) {
			expect(Math.hypot(n[v * 3]!, n[v * 3 + 1]!, n[v * 3 + 2]!)).toBeCloseTo(1, 5);
		}
	});
});
