import { describe, expect, it } from 'vitest';
import { cityLayout, overhangs } from '../../core/city/layout';
import { levelsOf, macrossCity } from '../../core/city/levels';
import { buildCity, capped, TILES_X, TILES_Z, triangleCounts } from './build';
import { budgetChecks } from './build.checks';
import { Geo, P } from './geometry';
import { drawHoldDress } from './holdDress';
import { holdDress } from '../../core/city/holdDress';
import { hullFaces } from '../../core/city/hull';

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

	// Seed 29, the heaviest on both lines; 27 and 11 too in build.sweep.test.ts,
	// which `npm run ci` and CI run (#472).
	budgetChecks([29]);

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

	it('winds every triangle of the road paint face up, so none is culled (#512)', () => {
		// Geo.quad's convention: a face looks along cross(c - a, b - a). One wound
		// the other way faces down, and the material culls it: never drawn.
		const paint = [
			full.markings,
			buildCity(macrossCity(5), { lowPower: true }).markings,
			buildCity(macrossCity(29), { lowPower: false }).markings
		];
		for (const g of paint) {
			const p = g.positions;
			let down = 0;
			for (let t = 0; t < g.indices.length; t += 3) {
				const [i, j, k] = [g.indices[t]! * 3, g.indices[t + 1]! * 3, g.indices[t + 2]! * 3];
				const ux = p[k]! - p[i]!,
					uz = p[k + 2]! - p[i + 2]!,
					vx = p[j]! - p[i]!,
					vz = p[j + 2]! - p[i + 2]!;
				// y of cross(c - a, b - a); an arrow head's folded half has none.
				if (uz * vx - ux * vz < -1e-9 || g.normals[i + 1]! < 0.999) down++;
			}
			expect(down).toBe(0);
		}
	});

	it('draws the tram’s train in the hold, flagged to ride the shader’s offset, and nothing else so (#297)', () => {
		const levels = buildCity(macrossCity(5), { lowPower: true });
		const moving = (g: (typeof levels.tiles)[number]) => {
			let n = 0;
			// Flag 4 (8 is a tall lobby's walls, #633).
			for (let i = 3; i < g.faces.length; i += 4) if (Math.floor(g.faces[i]! / 4) % 2 === 1) n++;
			return n;
		};
		expect(moving(levels.hold)).toBeGreaterThan(50);
		for (const t of levels.tiles) expect(moving(t)).toBe(0);
		expect(moving(full.hold)).toBe(0);
	});
	it('plates the three hold walls, adding no triangles (#359, standard since #368), and the hull faces as them (#672)', () => {
		let n = 0;
		for (let i = 2; i < full.hold.faces.length; i += 4) if (full.hold.faces[i] === 20) n++;
		// Four corners a quad: the three walls, and each piece of the hull's curved faces.
		const pieces = layout.hull
			? hullFaces(layout.hull).reduce((k, f) => k + f.points.length - 1, 0)
			: 0;
		expect(pieces).toBeGreaterThan(0);
		expect(n).toBe(12 + 4 * pieces);
	});
});

describe('the hold dressing (#670)', () => {
	const bare = buildCity(layout, { lowPower: false, holdDress: false });
	const patterns = (g: typeof full.hold) => {
		const seen = new Set<number>();
		for (let i = 2; i < g.faces.length; i += 4) seen.add(g.faces[i]!);
		return seen;
	};

	it('cuts the ceiling into lit bays and hangs the dressing in the hold, in its one mesh', () => {
		expect(patterns(full.hold)).toContain(P.holdCeiling);
		expect(patterns(full.hold)).toContain(P.hazard);
		expect(patterns(full.hold)).not.toContain(P.ceiling);
		expect(full.tiles.map((t) => t.triangleCount)).toEqual(bare.tiles.map((t) => t.triangleCount));
		expect(full.hold.triangleCount - bare.hold.triangleCount).toBeGreaterThan(1500);
	});

	it('leaves the hold as it was with ?holddress=off', () => {
		expect(patterns(bare.hold)).toContain(P.ceiling);
		expect(patterns(bare.hold)).not.toContain(P.holdCeiling);
		expect(bare.hold.triangleCount).toBeLessThan(full.hold.triangleCount);
	});

	it('turns every triangle of the dressing to face the way its normals do, so none is culled', () => {
		const g = new Geo();
		drawHoldDress(g, holdDress(layout), false);
		const p = g.positions,
			n = g.normals;
		let wrong = 0;
		for (let t = 0; t < g.indices.length; t += 3) {
			const [i, j, k] = [g.indices[t]! * 3, g.indices[t + 1]! * 3, g.indices[t + 2]! * 3];
			// Geo.quad's convention: a face looks along cross(c - a, b - a).
			const u = [p[k]! - p[i]!, p[k + 1]! - p[i + 1]!, p[k + 2]! - p[i + 2]!];
			const v = [p[j]! - p[i]!, p[j + 1]! - p[i + 1]!, p[j + 2]! - p[i + 2]!];
			const c = [
				u[1]! * v[2]! - u[2]! * v[1]!,
				u[2]! * v[0]! - u[0]! * v[2]!,
				u[0]! * v[1]! - u[1]! * v[0]!
			];
			const sum = [0, 1, 2].map((a) => n[i + a]! + n[j + a]! + n[k + a]!);
			if (c[0]! * sum[0]! + c[1]! * sum[1]! + c[2]! * sum[2]! < 0) wrong++;
		}
		expect(g.triangleCount).toBeGreaterThan(1000);
		expect(wrong).toBe(0);
	});
});

describe('undersides (#401)', () => {
	it('caps a part that hangs past the one below, and nothing resting on it', () => {
		const part = (x0: number, x1: number, y0: number, y1: number, shape = 'box') =>
			({ shape, x0, x1, y0, y1, z0: 0, z1: 10 }) as never;
		const podium = part(0, 20, 0, 10);
		expect(overhangs([podium, part(0, 20, 10, 50)], 1)).toBe(false);
		expect(overhangs([podium, part(5, 15, 10, 50)], 1)).toBe(false);
		expect(overhangs([podium, part(-5, 25, 10, 50)], 1)).toBe(true);
		expect(overhangs([podium, part(5, 15, 14, 50)], 1)).toBe(true);
		expect(overhangs([part(0, 20, 0, 10, 'cylinder'), part(5, 15, 10, 50)], 1)).toBe(true);
		expect(overhangs([podium], 0)).toBe(false);
	});

	it('finds overhangs in the cities the game builds', () => {
		let found = 0;
		for (const seed of [5, 29, 11]) {
			const l = macrossCity(seed);
			for (const b of l.buildings)
				b.parts.forEach((_, i) => {
					if (overhangs(b.parts, i)) found++;
				});
		}
		expect(found).toBeGreaterThan(0);
	});
});

describe('cornices (#419)', () => {
	it('caps every box part of 6 m or more, and nothing else', () => {
		const parts = layout.buildings.flatMap((b) => b.parts);
		const boxes = parts.filter((p) => p.shape === 'box' && p.y1 - p.y0 >= 6);
		expect(boxes.length).toBeGreaterThan(100);
		expect(parts.filter(capped)).toEqual(boxes);
	});
});
