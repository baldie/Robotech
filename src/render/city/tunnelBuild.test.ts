// The road tunnel's walkways (#3780): closed at both portals where the ramps
// meet them, and open at the inner stretch joints where one 100 m piece meets
// the next.
import { describe, expect, it } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { TUNNEL, type Tunnel } from '../../core/city/tunnel';
import { Geo } from './geometry';
import { drawTunnel } from './tunnelBuild';

const EPS = 1e-4;

/**
 * Total area (m²) of triangles in `g` lying in the plane `x = at`, within
 * `[y0, y1]` and `[z0, z1]`, wound and normal-aligned to face `outSign` along x.
 */
function portalCapArea(
	g: Geo,
	at: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number,
	outSign: -1 | 1
): number {
	const p = g.positions;
	const n = g.normals;
	const idx = g.indices;
	let area = 0;
	for (let k = 0; k < idx.length; k += 3) {
		const i0 = idx[k]! * 3;
		const i1 = idx[k + 1]! * 3;
		const i2 = idx[k + 2]! * 3;
		const xs = [p[i0]!, p[i1]!, p[i2]!];
		if (!xs.every((x) => Math.abs(x - at) < EPS)) continue;
		const ys = [p[i0 + 1]!, p[i1 + 1]!, p[i2 + 1]!];
		if (!ys.every((y) => y >= y0 - EPS && y <= y1 + EPS)) continue;
		const zs = [p[i0 + 2]!, p[i1 + 2]!, p[i2 + 2]!];
		if (!zs.every((z) => z >= z0 - EPS && z <= z1 + EPS)) continue;
		// Geo.quad's winding convention: front faces cross(c - a, b - a).
		const ux = p[i2]! - p[i0]!;
		const uy = p[i2 + 1]! - p[i0 + 1]!;
		const uz = p[i2 + 2]! - p[i0 + 2]!;
		const vx = p[i1]! - p[i0]!;
		const vy = p[i1 + 1]! - p[i0 + 1]!;
		const vz = p[i1 + 2]! - p[i0 + 2]!;
		const cx = uy * vz - uz * vy;
		const cy = uz * vx - ux * vz;
		const cz = ux * vy - uy * vx;
		if (cx * outSign <= 0) continue;
		if (n[i0]! * outSign <= 0.99 || n[i1]! * outSign <= 0.99 || n[i2]! * outSign <= 0.99) continue;
		area += 0.5 * Math.hypot(cx, cy, cz);
	}
	return area;
}

/** Vertical x-plane triangles in the walkway's height band strictly between the two portals. */
function innerWalkwayCaps(g: Geo, t: Tunnel): number {
	const [w, e] = t.mouths;
	const y0 = t.road;
	const y1 = t.road + TUNNEL.walkwayRise;
	const p = g.positions;
	const idx = g.indices;
	let count = 0;
	for (let k = 0; k < idx.length; k += 3) {
		const i0 = idx[k]! * 3;
		const i1 = idx[k + 1]! * 3;
		const i2 = idx[k + 2]! * 3;
		const ax = p[i0]!,
			bx = p[i1]!,
			cx = p[i2]!;
		if (Math.abs(ax - bx) >= EPS || Math.abs(ax - cx) >= EPS) continue;
		if (ax <= w.portal + 1e-3 || ax >= e.portal - 1e-3) continue;
		const ys = [p[i0 + 1]!, p[i1 + 1]!, p[i2 + 1]!];
		if (!ys.every((y) => y >= y0 - EPS && y <= y1 + EPS)) continue;
		count++;
	}
	return count;
}

describe('tunnel walkway end faces (#3780)', () => {
	const each = TUNNEL.walkway * TUNNEL.walkwayRise;
	const both = 2 * each;

	for (const seed of [1, 2]) {
		it(`seed ${seed}: closes both walkways facing out at each portal, with no caps at inner joints`, () => {
			const t = macrossCity(seed, { tunnel: true }).tunnel!;
			expect(t).toBeTruthy();
			const g = new Geo();
			drawTunnel(t, () => g, new Geo());
			const [w, e] = t.mouths;
			const y0 = t.road;
			const y1 = t.road + TUNNEL.walkwayRise;
			for (const [portal, out] of [
				[w.portal, -1],
				[e.portal, 1]
			] as const) {
				expect(portalCapArea(g, portal, y0, y1, t.z0, t.z1, out)).toBeCloseTo(both, 5);
				expect(portalCapArea(g, portal, y0, y1, t.z0, t.z0 + TUNNEL.walkway, out)).toBeCloseTo(
					each,
					5
				);
				expect(portalCapArea(g, portal, y0, y1, t.z1 - TUNNEL.walkway, t.z1, out)).toBeCloseTo(
					each,
					5
				);
			}
			expect(innerWalkwayCaps(g, t)).toBe(0);
		});
	}

	it('closes both portals on a single-stretch tunnel and at the 100 m stretch boundary', () => {
		const base = macrossCity(1, { tunnel: true }).tunnel!;
		const [w, e] = base.mouths;
		for (const length of [50, 100, 100 + 5e-7]) {
			const portal = w.portal + length;
			const t: Tunnel = {
				...base,
				mouths: [w, { ...e, portal, x0: portal, x1: portal + (e.x1 - e.x0) }]
			};
			const g = new Geo();
			drawTunnel(t, () => g, new Geo());
			const y0 = t.road;
			const y1 = t.road + TUNNEL.walkwayRise;
			expect(portalCapArea(g, w.portal, y0, y1, t.z0, t.z1, -1)).toBeCloseTo(both, 5);
			expect(portalCapArea(g, portal, y0, y1, t.z0, t.z1, 1)).toBeCloseTo(both, 5);
			expect(innerWalkwayCaps(g, t)).toBe(0);
		}
	});
});
