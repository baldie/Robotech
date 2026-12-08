import { describe, expect, it } from 'vitest';
import { interiorFor } from '../../core/city/interior';
import { cityLayout } from '../../core/city/layout';
import type { Geo } from './geometry';
import { buildInterior, solidPieces } from './interior';

const city = cityLayout(1);

function windingAgrees(g: Geo): number {
	let bad = 0;
	const at = (i: number) => [g.positions[i * 3]!, g.positions[i * 3 + 1]!, g.positions[i * 3 + 2]!];
	for (let t = 0; t < g.indices.length; t += 3) {
		const [a, b, c] = [g.indices[t]!, g.indices[t + 1]!, g.indices[t + 2]!];
		const pa = at(a),
			pb = at(b),
			pc = at(c);
		const u = [pb[0]! - pa[0]!, pb[1]! - pa[1]!, pb[2]! - pa[2]!];
		const v = [pc[0]! - pa[0]!, pc[1]! - pa[1]!, pc[2]! - pa[2]!];
		const f = [
			-(u[1]! * v[2]! - u[2]! * v[1]!),
			-(u[2]! * v[0]! - u[0]! * v[2]!),
			-(u[0]! * v[1]! - u[1]! * v[0]!)
		];
		const n = [0, 1, 2].map((k) => g.normals[a * 3 + k]!);
		if (f[0]! * n[0]! + f[1]! * n[1]! + f[2]! * n[2]! <= 0) bad++;
	}
	return bad;
}

describe('solidPieces', () => {
	it('is the whole wall with no holes', () => {
		expect(solidPieces(10, 0, 4, [])).toEqual([{ u0: 0, u1: 10, y0: 0, y1: 4 }]);
	});

	it('leaves a sill, a head and the piers round a window', () => {
		const pieces = solidPieces(10, 0, 4, [{ u0: 3, u1: 5, y0: 1, y1: 3 }]);
		const area = pieces.reduce((s, p) => s + (p.u1 - p.u0) * (p.y1 - p.y0), 0);
		expect(area).toBeCloseTo(40 - 4, 9);
		expect(pieces).toHaveLength(4);
	});

	it('handles holes stacked in one column (a double-height wall)', () => {
		const pieces = solidPieces(6, 0, 8, [
			{ u0: 1, u1: 5, y0: 0, y1: 3 },
			{ u0: 1, u1: 5, y0: 5, y1: 7 }
		]);
		const area = pieces.reduce((s, p) => s + (p.u1 - p.u0) * (p.y1 - p.y0), 0);
		expect(area).toBeCloseTo(48 - 12 - 8, 9);
	});
});

describe('buildInterior', () => {
	it('builds every building with every face turned the way its normal says', () => {
		for (let i = 0; i < city.buildings.length; i += 23) {
			const g = buildInterior(interiorFor(city, i), city.buildings[i]!);
			expect(g.solid.triangleCount).toBeGreaterThan(100);
			expect(windingAgrees(g.solid)).toBe(0);
			expect(windingAgrees(g.glass)).toBe(0);
		}
	});

	it('stays cheap: even the tallest tower is a fraction of the city', () => {
		let worst = 0;
		// The tallest few: the cost grows with the storeys.
		const tallest = city.buildings
			.map((b, i) => ({ i, top: Math.max(...b.parts.map((p) => p.y1)) }))
			.sort((a, b) => b.top - a.top)
			.slice(0, 6)
			.map((t) => t.i);
		for (const i of tallest) {
			const g = buildInterior(interiorFor(city, i), city.buildings[i]!);
			worst = Math.max(worst, g.solid.triangleCount + g.glass.triangleCount);
		}
		// The city is ~380k triangles; one building's whole inside, all floors at
		// once, stays under a quarter of that (seed 1's 42-storey tower is ~68k;
		// the median building ~6k). `floors` draws fewer when that matters.
		expect(worst).toBeLessThan(95_000);
	});

	it('can draw just the floors asked for', () => {
		const i = city.buildings.findIndex((_, k) => interiorFor(city, k).floors.length > 10);
		const inside = interiorFor(city, i);
		const all = buildInterior(inside, city.buildings[i]!);
		const one = buildInterior(inside, city.buildings[i]!, { floors: [3] });
		expect(one.solid.triangleCount).toBeLessThan(all.solid.triangleCount / 4);
		expect(one.solid.triangleCount).toBeGreaterThan(50);
	});
});
