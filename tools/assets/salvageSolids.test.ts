// The solids the Earth salvage kit's made parts are built from (#3444) wind
// counter-clockwise seen from outside, so none is culled near side first.
import { describe, expect, it } from 'vitest';
import { boxMesh, cavityBox, cylMesh, rockMesh, type Tri, type V3 } from './salvageSolids';

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];

/** The faces of a convex solid round `middle` that face in towards it. */
const inward = (tris: readonly Tri[], middle: V3) =>
	tris.filter(({ p: [a, b, c] }) => dot(cross(sub(b, a), sub(c, a)), sub(a, middle)) <= 0);

/** A closed mesh's volume (m³): negative when it is inside out. */
const volume = (tris: readonly Tri[]) =>
	tris.reduce((sum, { p: [a, b, c] }) => sum + dot(a, cross(b, c)) / 6, 0);

describe("the salvage kit's made solids (#3444)", () => {
	it.each(['x', 'y', 'z'] as const)('wind a cylinder along %s outward', (axis) => {
		const [r, long, segs] = [0.2, 0.9, 8];
		const tris = cylMesh(1, 2, -3, r, long, '#808080', axis, segs);
		expect(tris).toHaveLength(segs * 4);
		expect(inward(tris, [1, 2, -3])).toEqual([]);
		const round = (segs / 2) * r * r * Math.sin((2 * Math.PI) / segs);
		expect(volume(tris)).toBeCloseTo(round * long, 6);
	});

	it('wind a box, an open bay and a rock outward', () => {
		expect(inward(boxMesh(1, 2, -3, 0.4, 0.6, 0.8, '#808080'), [1, 2, -3])).toEqual([]);
		expect(inward(rockMesh(1, 2, -3, 1, 0.8, 1.2, 3, '#808080'), [1, 2, -3])).toEqual([]);
		expect(volume(cavityBox(1, 2, -3, 0.4, 0.6, 0.8, '#808080'))).toBeGreaterThan(0);
	});
});
