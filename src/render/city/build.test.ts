import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/layout';
import { levelsOf, macrossCity } from '../../core/city/levels';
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

	it('holds the budget at the worst of seeds 0-39, levels on, and the city at 16 draw calls', () => {
		let worstFull = 0,
			worstLite = 0;
		// Measured over seeds 0-39 with the levels on (#297) and the varied roofs (#337), which
		// only add: 29 is the heaviest full city (430,726), 11 the heaviest low-power one
		// (224,173); 11 is the next heaviest full one (427,447), 27 the next low-power (224,132).
		// Re-measure if a round adds geometry.
		for (const seed of [29, 27, 11]) {
			const l = macrossCity(seed);
			const f = buildCity(l, { lowPower: false });
			const w = buildCity(l, { lowPower: true });
			worstFull = Math.max(worstFull, total(f));
			worstLite = Math.max(worstLite, total(w));
			// One draw call per tile, the hold (the tram's train rides in it), the lane paint, the window glass and the signs.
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

	it('paints lane lines on the road, a little above it, and up on the highway', () => {
		expect(full.markings.triangleCount).toBeGreaterThan(1000);
		const deck = layout.highway!.y + 0.01;
		let up = 0;
		for (let i = 1; i < full.markings.positions.length; i += 3) {
			const y = full.markings.positions[i]!;
			if (Math.abs(y - deck) < 1e-4) up++;
			else expect(y).toBeCloseTo(0.01, 6);
		}
		// A dash every 12 m down the highway's length (#322).
		const length = layout.highway!.spans.reduce((n, s) => n + s.length, 0);
		expect(up / 4).toBeGreaterThan(length / 12 - 2);
	});

	it('paints the centre line over every road bridge of the levels, and faces it up (#322)', () => {
		const l = macrossCity(5);
		const g = buildCity(l, { lowPower: true }).markings;
		const { overpasses } = levelsOf(l);
		expect(overpasses.length).toBeGreaterThan(0);
		for (const o of overpasses) {
			let dashes = 0;
			for (let v = 0; v < g.vertexCount; v++) {
				const [x, y, z] = [g.positions[v * 3]!, g.positions[v * 3 + 1]!, g.positions[v * 3 + 2]!];
				if (Math.abs(y - (o.y + 0.01)) < 1e-6 && x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1) {
					dashes++;
					expect(g.normals[v * 3 + 1]).toBeCloseTo(1, 6);
				}
			}
			expect(dashes / 4).toBeGreaterThanOrEqual(2);
		}
		// The highway's too, turned with each span.
		const deck = l.highway!.y + 0.01;
		for (let v = 0; v < g.vertexCount; v++)
			if (Math.abs(g.positions[v * 3 + 1]! - deck) < 1e-4)
				expect(g.normals[v * 3 + 1]).toBeCloseTo(1, 6);
	});

	it('draws the tram’s train in the hold, flagged to ride the shader’s offset, and nothing else so (#297)', () => {
		const levels = buildCity(macrossCity(5), { lowPower: true });
		const moving = (g: (typeof levels.tiles)[number]) => {
			let n = 0;
			for (let i = 3; i < g.faces.length; i += 4) if (g.faces[i]! >= 4) n++;
			return n;
		};
		expect(moving(levels.hold)).toBeGreaterThan(50);
		for (const t of levels.tiles) expect(moving(t)).toBe(0);
		expect(moving(full.hold)).toBe(0);
	});
	it('plates the three hold walls only with the toggle on, adding no triangles (#359)', () => {
		const plated = buildCity(layout, { lowPower: false, platedHold: true });
		const platedFaces = (g: typeof full.hold) => {
			let n = 0;
			for (let i = 2; i < g.faces.length; i += 4) if (g.faces[i] === 20) n++;
			return n;
		};
		expect(platedFaces(full.hold)).toBe(0);
		expect(platedFaces(plated.hold)).toBe(12);
		expect(plated.hold.triangleCount).toBe(full.hold.triangleCount);
		// Off by option is the same arrays as no option: today's game, byte for byte.
		const off = buildCity(layout, { lowPower: false, platedHold: false });
		expect(Array.from(off.hold.faces)).toEqual(Array.from(full.hold.faces));
		expect(Array.from(off.hold.colors)).toEqual(Array.from(full.hold.colors));
	});
});
