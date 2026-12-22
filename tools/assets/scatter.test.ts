// A pre-fractured prop's pieces laid out as one static heap (#1210).
import { describe, expect, it } from 'vitest';
import { applyTo, restingFree, scatterPlan, type PieceShape } from './scatter';

/** A box's corners, as a flat xyz list. */
function boxCorners(min: number[], max: number[]): Float32Array {
	const out: number[] = [];
	for (const x of [min[0]!, max[0]!])
		for (const y of [min[1]!, max[1]!]) for (const z of [min[2]!, max[2]!]) out.push(x, y, z);
	return Float32Array.from(out);
}

const bounds = (p: ArrayLike<number>) => {
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	for (let i = 0; i < p.length; i += 3)
		for (let k = 0; k < 3; k++) {
			min[k] = Math.min(min[k]!, p[i + k]!);
			max[k] = Math.max(max[k]!, p[i + k]!);
		}
	return { min, max };
};

/** A crate's worth of pieces: a 1 m box cut in five, as the pack's crates are. */
const CRATE: PieceShape[] = [
	boxCorners([-0.5, 0, -0.5], [0, 0.5, 0]),
	boxCorners([0, 0, -0.5], [0.5, 0.5, 0.5]),
	boxCorners([-0.5, 0, 0], [0, 0.5, 0.5]),
	boxCorners([-0.5, 0.5, -0.5], [0.5, 0.9, 0.5]),
	boxCorners([-0.45, 0.9, -0.45], [0.45, 1, 0.45])
];

describe('scatterPlan (#1210)', () => {
	it('is the same heap for the same seed, another for another', () => {
		const a = scatterPlan(CRATE, 7, 0.5);
		expect(scatterPlan(CRATE, 7, 0.5)).toEqual(a);
		expect(scatterPlan(CRATE, 8, 0.5)).not.toEqual(a);
	});

	it('lays every piece on the ground, no taller than it stood, out from the middle', () => {
		for (const seed of [1, 2, 3, 1210]) {
			const plan = scatterPlan(CRATE, seed, 0.5);
			CRATE.forEach((piece, i) => {
				const before = bounds(piece);
				const after = bounds(applyTo(piece, plan[i]!));
				expect(after.min[1], `seed ${seed} piece ${i} on the ground`).toBeCloseTo(0, 5);
				// On its broadest face: never taller than it stood, nor than its widest side.
				const h0 = before.max[1]! - before.min[1]!;
				expect(after.max[1]! - after.min[1]!).toBeLessThanOrEqual(h0 + 1e-5);
				const reach = (b: typeof before) =>
					Math.hypot((b.min[0]! + b.max[0]!) / 2, (b.min[2]! + b.max[2]!) / 2);
				expect(reach(after), `seed ${seed} piece ${i} pushed out`).toBeGreaterThan(reach(before));
				// But not flung: within the spread of the prop's own half-width.
				expect(reach(after)).toBeLessThan(reach(before) + 0.5 * Math.hypot(0.5, 0.5) + 0.01);
			});
		}
	});
});

describe('restingFree (#1210)', () => {
	it('leaves out the faces a piece lies on, and keeps the rest', () => {
		// A unit cube on the ground: 12 triangles, the two of its floor face down at y = 0.
		const p = boxCorners([0, 0, 0], [1, 1, 1]);
		// Corners: index = x*4 + y*2 + z.
		const quads = [
			[0, 4, 5, 1], // floor (y = 0), wound to face down
			[2, 3, 7, 6], // top
			[0, 1, 3, 2], // x = 0
			[4, 6, 7, 5], // x = 1
			[0, 2, 6, 4], // z = 0
			[1, 5, 7, 3] // z = 1
		];
		const indices = Uint32Array.from(quads.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]));
		const kept = restingFree(p, indices);
		expect(kept.length / 3).toBe(10);
		// Lifted off the ground, nothing rests: all twelve stay.
		const lifted = p.map((v, i) => (i % 3 === 1 ? v + 0.2 : v));
		expect(restingFree(lifted, indices).length / 3).toBe(12);
	});
});
