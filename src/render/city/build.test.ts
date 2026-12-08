import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/layout';
import { buildCity, TILES_X, TILES_Z, triangleCounts } from './build';

const layout = cityLayout(5);
const full = buildCity(layout, { lowPower: false });
const lite = buildCity(layout, { lowPower: true });
const total = (g: typeof full) => Object.values(triangleCounts(g)).reduce((a, b) => a + b, 0);

describe('buildCity', () => {
	it('cuts the city into tiles, every one of them built on', () => {
		expect(full.tiles).toHaveLength(TILES_X * TILES_Z);
		for (const t of full.tiles) expect(t.triangleCount).toBeGreaterThan(1000);
	});

	it('stays inside the triangle budget, and the low-power city well under it', () => {
		expect(total(full)).toBeLessThan(450_000);
		expect(total(lite)).toBeLessThan(0.7 * total(full));
		expect(total(lite)).toBeLessThan(300_000);
	});

	it('holds the budget at the worst of seeds 0-39, and the city at 16 draw calls', () => {
		let worstFull = 0,
			worstLite = 0;
		// Measured over seeds 0-39: 29 is the heaviest full city (421,942), 27 the heaviest
		// low-power one (219,744); 11, 5 and 2 are the next heaviest. Re-measure if a round adds geometry.
		for (const seed of [29, 27, 11, 5]) {
			const l = cityLayout(seed);
			const f = buildCity(l, { lowPower: false });
			const w = buildCity(l, { lowPower: true });
			worstFull = Math.max(worstFull, total(f));
			worstLite = Math.max(worstLite, total(w));
			// One draw call per tile, the hold, the lane paint, the window glass and the signs.
			expect(f.tiles.filter((t) => t.indices.length).length + 3 + (f.signs.length ? 1 : 0)).toBe(
				16
			);
		}
		expect(worstFull).toBeLessThan(450_000);
		expect(worstLite).toBeLessThan(300_000);
	});

	it('keeps every vertex attribute in step', () => {
		for (const g of [...full.tiles, full.hold, full.markings]) {
			const n = g.vertexCount;
			expect(g.normals.length).toBe(n * 3);
			expect(g.colors.length).toBe(n * 4);
			expect(g.uvs.length).toBe(n * 2);
			expect(g.uv2s.length).toBe(n * 2);
			expect(g.faces.length).toBe(n * 4);
			expect(g.indices.reduce((m, i) => Math.max(m, i), 0)).toBeLessThan(n);
		}
	});

	it('paints lane lines on the road, a little above it', () => {
		expect(full.markings.triangleCount).toBeGreaterThan(1000);
		for (let i = 1; i < full.markings.positions.length; i += 3)
			expect(full.markings.positions[i]).toBeCloseTo(0.01, 6);
	});
});
