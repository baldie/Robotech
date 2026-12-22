// No sun under a roof (#1085): every surface drawn under the tunnel's roof is
// covered, so the shaders give it the roof's light and never the sun's band,
// the shadow maps or the street's contact field; nothing open to the sky is.
// Seeded cities with the tunnel, so it holds wherever their trees and
// buildings stand.
import { describe, expect, it } from 'vitest';
import { coverDepth, coveredSpaces, isCovered, MAX_COVERED } from '../../core/city/covered';
import { macrossCity } from '../../core/city/levels';
import { TUNNEL, tunnelCarSpots, type Tunnel } from '../../core/city/tunnel';
import { Geo } from './geometry';
import { COVER_LIGHT, coverArrays } from './cover';
import { cityFragment } from './shader';
import { propFragment } from './propShader';
import { drawTunnel } from './tunnelBuild';

const SEEDS = [5, 17, 1085];

/** Each triangle's centroid: a point every fragment of it is drawn near. */
function centroids(g: Geo): [number, number, number][] {
	const p = g.positions;
	const i = g.indices;
	const out: [number, number, number][] = [];
	for (let t = 0; t < i.length; t += 3) {
		const a = i[t]! * 3,
			b = i[t + 1]! * 3,
			c = i[t + 2]! * 3;
		out.push([
			(p[a]! + p[b]! + p[c]!) / 3,
			(p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3,
			(p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3
		]);
	}
	return out;
}

const underRoof = (t: Tunnel, [x, y, z]: readonly number[]) =>
	x! > t.mouths[0].portal &&
	x! < t.mouths[1].portal &&
	z! >= t.z0 - 1e-3 &&
	z! <= t.z1 + 1e-3 &&
	y! < -TUNNEL.roof + 1e-3;

for (const seed of SEEDS) {
	describe(`city ${seed} with its tunnel`, () => {
		const layout = macrossCity(seed, { tunnel: true });
		const t = layout.tunnel!;
		const spaces = coveredSpaces(layout);

		it('has the tunnel as its one covered space', () => {
			expect(t).toBeTruthy();
			expect(spaces).toHaveLength(1);
		});

		it('covers every surface drawn under the roof, and none open to the sky', () => {
			const tiles = new Map<string, Geo>();
			const tile = (x: number, z: number) => {
				const k = `${Math.round(x)},${Math.round(z)}`;
				if (!tiles.has(k)) tiles.set(k, new Geo());
				return tiles.get(k)!;
			};
			const markings = new Geo();
			drawTunnel(t, tile, markings);
			let under = 0,
				open = 0;
			const wrong: string[] = [];
			for (const g of [...tiles.values(), markings])
				for (const c of centroids(g)) {
					const inside = underRoof(t, c);
					if (inside) under++;
					else open++;
					if (isCovered(spaces, ...c) !== inside)
						wrong.push(
							`${c.map((v) => v.toFixed(1)).join(',')} ${inside ? 'lit by the sun' : 'covered'}`
						);
				}
			expect(under).toBeGreaterThan(100);
			expect(open).toBeGreaterThan(10);
			expect(wrong.slice(0, 5)).toEqual([]);
		});

		it('keeps the street, its trees and buildings in the sun, and what stands under them out of it', () => {
			let over = 0;
			for (const p of layout.props) {
				if (p.x <= t.mouths[0].portal || p.x >= t.mouths[1].portal) continue;
				if (p.z <= t.z0 || p.z >= t.z1) continue;
				over++;
				// The tree on the median in the sun; the lanes straight under it not.
				expect(isCovered(spaces, p.x, p.y + 0.01, p.z)).toBe(false);
				expect(isCovered(spaces, p.x, t.road + 0.01, p.z)).toBe(true);
				expect(isCovered(spaces, p.x, -TUNNEL.roof - 0.1, p.z)).toBe(true);
			}
			expect(over).toBeGreaterThan(0);
			for (const b of layout.buildings)
				for (const part of b.parts)
					expect(
						isCovered(spaces, (part.x0 + part.x1) / 2, part.y1 - 0.01, (part.z0 + part.z1) / 2)
					).toBe(false);
		});

		it('covers the cars stopped in the tunnel, and fades the PBR lights in from each mouth', () => {
			for (const c of tunnelCarSpots(t)) expect(isCovered(spaces, c.x, t.road + 1, c.z)).toBe(true);
			const [w, e] = t.mouths;
			const y = t.road + 8;
			expect(coverDepth(spaces, w.portal - 5, y, t.z, 30)).toBe(0);
			expect(coverDepth(spaces, w.portal + 15, y, t.z, 30)).toBeCloseTo(0.5);
			expect(coverDepth(spaces, (w.portal + e.portal) / 2, y, t.z, 30)).toBe(1);
			expect(coverDepth(spaces, e.portal - 3, y, t.z, 30)).toBeCloseTo(0.1);
		});
	});
}

describe('the cover in the shaders', () => {
	it('has none without a tunnel', () => {
		expect(coveredSpaces(macrossCity(5))).toEqual([]);
	});

	it('packs unused slots as empty boxes', () => {
		const layout = macrossCity(5, { tunnel: true });
		const { min, max } = coverArrays(coveredSpaces(layout));
		expect(min).toHaveLength(MAX_COVERED * 4);
		for (let i = 1; i < MAX_COVERED; i++)
			for (let k = 0; k < 3; k++) expect(min[i * 4 + k]!).toBeGreaterThan(max[i * 4 + k]!);
	});

	it('skips the sun, the shadow maps and the contact field under a roof', () => {
		const city = cityFragment('full');
		expect(city).toContain('float sh = (cov > 0.5 ||');
		expect(city).toContain('if (cov > 0.5) lit = coverLit(n);');
		expect(city).toMatch(/if \(cov > 0\.5\) \{\s*\} else if \(n\.y > 0\.5\)/);
		expect(propFragment('full')).toContain('float sh = cov > 0.5 ? 0.0');
		for (const s of [cityFragment('off'), cityFragment('contact'), propFragment('off')])
			expect(s).toContain('lit = coverLit(n);');
	});

	it('is darker than the street, the road still lit by its lamps', () => {
		const road = COVER_LIGHT.ambient + COVER_LIGHT.lamps;
		// The street's road in the sun: the city's middle-to-top band, 0.85.
		expect(road).toBeLessThan(0.75);
		expect(road).toBeGreaterThan(0.5);
		expect(COVER_LIGHT.ambient).toBeLessThan(road);
	});
});
