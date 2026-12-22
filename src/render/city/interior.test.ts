import { describe, expect, it } from 'vitest';
import { facetsOf, interiorFor } from '../../core/city/interior';
import type { Part } from '../../core/city/layout';
import { cityLayout } from '../../core/city/layout';
import { Geo, P, type FaceStyle } from './geometry';
import { buildInterior, LIGHT_VERTICES, paneStyle, solidPieces, spansLess } from './interior';
import { PANE_LOOK, streetPaneAlpha } from './interiorView';
import { ITEM_TRIANGLES } from '../../core/city/kits';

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
		// Include all three dolls and four overlapping collection bursts.
		const pickups = 3 * ITEM_TRIANGLES['doll/doll']! + 4 * 16;
		expect(worst + pickups).toBeLessThan(95_000);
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

describe('facetsOf and the facade geometry (#217)', () => {
	const style: FaceStyle = { color: [1, 1, 1], pattern: P.ribbon };
	const base = { y0: 8, y1: 40, facade: 'ribbon', color: 0, shops: false } as const;
	const parts: [string, Part, (g: Geo, p: Part) => void][] = [
		[
			'box',
			{ ...base, shape: 'box', x0: 10, x1: 42, z0: -5, z1: 18 },
			(g, p) => g.box(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1, style)
		],
		[
			'wedge',
			{ ...base, shape: 'wedge', x0: 0, x1: 30, z0: 0, z1: 24, slope: { side: 'x1', drop: 9 } },
			(g, p) =>
				g.wedge(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1, p.slope!.side, p.slope!.drop, style, style)
		],
		[
			'chamfer',
			{ ...base, shape: 'chamfer', x0: -20, x1: 16, z0: 3, z1: 31, chamfer: 5 },
			(g, p) => g.chamfered(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1, p.chamfer!, style, style)
		],
		[
			'cylinder',
			{ ...base, shape: 'cylinder', x0: 0, x1: 22, z0: 0, z1: 22 },
			(g, p) =>
				g.cylinder(
					(p.x0 + p.x1) / 2,
					(p.z0 + p.z1) / 2,
					(p.x1 - p.x0) / 2,
					(p.z1 - p.z0) / 2,
					p.y0,
					p.y1,
					16,
					style
				)
		]
	];
	for (const [name, part, draw] of parts)
		it(`starts each ${name} wall's u where the city's geometry does`, () => {
			const g = new Geo();
			draw(g, part);
			const facets = facetsOf(part, () => false);
			expect(facets.length).toBe(name === 'cylinder' ? 16 : name === 'chamfer' ? 8 : 4);
			// A wall vertex at (x, y0, z) facing `out`, with this u.
			const has = (x: number, z: number, out: readonly [number, number], u: number) => {
				for (let i = 0; i < g.vertexCount; i++) {
					const px = g.positions[i * 3]!,
						py = g.positions[i * 3 + 1]!,
						pz = g.positions[i * 3 + 2]!;
					const nx = g.normals[i * 3]!,
						nz = g.normals[i * 3 + 2]!;
					if (Math.abs(px - x) > 1e-4 || Math.abs(pz - z) > 1e-4 || Math.abs(py - part.y0) > 1e-4)
						continue;
					if (nx * out[0] + nz * out[1] < 0.95) continue;
					if (Math.abs(g.uvs[i * 2]! - u) < 1e-3) return true;
				}
				return false;
			};
			for (const f of facets) {
				const l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
				expect(has(f.a[0], f.a[1], f.out, f.u0), `${name} start of wall at ${f.a}`).toBe(true);
				expect(
					has(f.b[0], f.b[1], f.out, f.u0 + l * f.uScale),
					`${name} end of wall at ${f.b}`
				).toBe(true);
			}
		});
});

describe('buildInterior lights (#626)', () => {
	it("says where every floor's ceiling lights are, so one can be put out in place", () => {
		const inside = interiorFor(city, 5);
		const { solid, lights } = buildInterior(inside, city.buildings[5]!);
		const withLights = inside.floors.filter((f) => f.lights.length).length;
		expect(lights.length).toBe(withLights);
		for (const run of lights) {
			expect(run.count).toBe(inside.floors[run.floor]!.lights.length);
			for (let v = run.start; v < run.start + run.count * LIGHT_VERTICES; v++)
				expect(solid.faces[v * 4 + 2]).toBe(P.light);
			// And the ceiling light's own height, just under its floor's ceiling.
			expect(solid.positions[run.start * 3 + 1]).toBeCloseTo(
				inside.floors[run.floor]!.ceiling - 0.02,
				4
			);
		}
	});
});

describe('the panes seen from the street (#650)', () => {
	it('stand in for the glass the city painted: its tint, translucent, never clear', () => {
		// Head on: enough tint to read as glass, little enough that the rooms read through it.
		expect(streetPaneAlpha(1)).toBe(PANE_LOOK.street);
		expect(streetPaneAlpha(1)).toBeGreaterThanOrEqual(0.3);
		expect(streetPaneAlpha(1)).toBeLessThanOrEqual(0.5);
		// More reflection, so more opaque, as the eye slants along the wall; never past solid.
		expect(streetPaneAlpha(0.3)).toBeGreaterThan(streetPaneAlpha(0.8));
		expect(streetPaneAlpha(0)).toBe(PANE_LOOK.edge);
		expect(PANE_LOOK.edge).toBeLessThanOrEqual(1);
		// From the room, as #217 drew it.
		expect(PANE_LOOK.room).toBe(0.16);
	});

	it("say which glass they stand in for: the shopfronts' on a shop floor, else the facade's", () => {
		const shop = city.buildings.find((b) => b.parts[0]!.shops)!;
		expect(paneStyle(shop, 0, 0).shops).toBe(true);
		expect(paneStyle(shop, 0, 1).shops).toBe(false);
		const curtain = city.buildings.find((b) => b.parts.some((p) => p.facade === 'curtain'))!;
		const part = curtain.parts.findIndex((p) => p.facade === 'curtain');
		expect(paneStyle(curtain, part, 3).pattern).toBe(P.curtain);
		expect(paneStyle(curtain, part, 3).ink).toBe(false);
	});
});

describe('a pane less what stands against the wall outside (#1531)', () => {
	const area = (s: readonly { u0: number; u1: number; y0: number; y1: number }[]) =>
		s.reduce((a, p) => a + (p.u1 - p.u0) * (p.y1 - p.y0), 0);

	it('keeps all of a pane nothing covers', () => {
		const pane = { u0: 0, u1: 2, y0: 0, y1: 3 };
		expect(spansLess(pane, [{ u0: 3, u1: 5, y0: 0, y1: 3 }])).toEqual([pane]);
	});

	it('cuts out a bridge end across its top, and only that', () => {
		// A pane 4 m wide, a deck 2 m wide across its top metre and on up.
		const left = spansLess({ u0: 0, u1: 4, y0: 0, y1: 3 }, [{ u0: 1, u1: 3, y0: 2, y1: 5 }]);
		expect(area(left)).toBeCloseTo(12 - 2, 9);
		for (const p of left) expect(p.u1 <= 1 || p.u0 >= 3 || p.y1 <= 2).toBe(true);
	});

	it('leaves nothing where a deck covers the whole pane', () => {
		expect(spansLess({ u0: 1, u1: 2, y0: 1, y1: 2 }, [{ u0: 0, u1: 3, y0: 0, y1: 3 }])).toEqual([]);
	});
});
