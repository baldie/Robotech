import { describe, expect, it } from 'vitest';
import { inkGeometry } from './ink';

// A unit square in y = 0 as two triangles, and a wall standing on its far edge.
const flat = {
	positions: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1],
	indices: [0, 2, 1, 0, 3, 2]
};

/** Which of a triangle's three edges are inked: the edge opposite corner j is, where bary j reaches 0. */
function inked(bary: Float32Array, tri: number): boolean[] {
	return [0, 1, 2].map(
		(j) => Math.min(...[0, 1, 2].map((v) => bary[(tri * 3 + v) * 3 + j]!)) === 0
	);
}

describe('inkGeometry', () => {
	it('gives every triangle its own three corners, with flat normals', () => {
		const g = inkGeometry(flat);
		expect(g.positions.length).toBe(6 * 3);
		expect(Array.from(g.indices)).toEqual([0, 1, 2, 3, 4, 5]);
		for (let v = 0; v < 6; v++) expect(g.normals[v * 3 + 1]).toBeCloseTo(1, 6);
	});

	it('inks the outline of a flat quad but not the diagonal through it', () => {
		const g = inkGeometry(flat);
		// Triangle 0 is (0, 2, 1): its diagonal 0-2 is opposite its corner 2 (vertex 1).
		expect(inked(g.bary, 0)).toEqual([true, true, false]);
		expect(inked(g.bary, 1)).toEqual([true, false, true]);
	});

	it('inks a crease sharper than the threshold, and not a gentle one', () => {
		const fold = (h: number) => ({
			positions: [0, 0, 0, 1, 0, 0, 0, 0, 1, 1, h, 1],
			indices: [0, 2, 1, 1, 2, 3]
		});
		// Shared edge 1-2: opposite corner 0 in the first triangle (vertex 0).
		expect(inked(inkGeometry(fold(5)).bary, 0)[0]).toBe(true);
		expect(inked(inkGeometry(fold(0.1)).bary, 0)[0]).toBe(false);
	});

	it('carries uvs and colours through to every corner, white and uv 0 when absent', () => {
		const g = inkGeometry({ ...flat, uvs: [0, 0, 1, 0, 1, 1, 0, 1], colors: null });
		expect(Array.from(g.uvs.slice(0, 6))).toEqual([0, 0, 1, 1, 1, 0]);
		expect(Array.from(g.colors.slice(0, 4))).toEqual([1, 1, 1, 1]);
	});
});
