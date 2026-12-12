// The hatch site rule (#1030), shared by two test files (#472):
//
//   hatch.test.ts         a sample of seeds, in `npm run ci:fast`;
//   hatch.sweep.test.ts   many seeds, with and without the tunnel, the exhaustive sweep.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { BEACON } from './beacon';
import { HATCH, hatchObstacles, hatchSites, pickHatch } from './hatch';

/** Beacon spots across the city: where a roof might be. */
const SPOTS = [
	{ x: 0, y: 20, z: 0 },
	{ x: -800, y: 20, z: -400 },
	{ x: 800, y: 20, z: 400 },
	{ x: -900, y: 20, z: 450 },
	{ x: 600, y: 20, z: -500 }
];

export function hatchChecks(seeds: readonly number[], tunnel: readonly boolean[] = [false]) {
	for (const seed of seeds)
		for (const t of tunnel) {
			const city = macrossCity(seed, { tunnel: t });
			const sites = hatchSites(city);
			it(`city ${seed}${t ? ' (tunnel)' : ''}: plenty of sites, each with its lift footprint clear`, () => {
				expect(sites.length).toBeGreaterThan(50);
				const obstacles = hatchObstacles(city);
				// The lift footprint: the Monster's 24 m by 22.1 m, turned any way.
				const reach = Math.hypot(24 / 2, 22.1 / 2);
				expect(HATCH.clear).toBeGreaterThan(reach);
				const bad: string[] = [];
				for (const s of sites) {
					if (s.at.y !== 0) bad.push(`${s.at.x},${s.at.z}: off the street`);
					let gap = Infinity;
					for (const r of obstacles) {
						const dx = Math.max(r.x0 - s.at.x, 0, s.at.x - r.x1);
						const dz = Math.max(r.z0 - s.at.z, 0, s.at.z - r.z1);
						gap = Math.min(gap, Math.hypot(dx, dz));
					}
					if (gap < HATCH.clear) bad.push(`${s.at.x},${s.at.z}: ${gap.toFixed(1)} m clear`);
					// On a grid street.
					const on = city.streets.some(
						(st) => Math.abs((st.axis === 'z' ? s.at.x : s.at.z) - st.at) < 1e-6
					);
					if (!on) bad.push(`${s.at.x},${s.at.z}: on no street`);
				}
				expect(bad).toEqual([]);
			});
			it(`city ${seed}${t ? ' (tunnel)' : ''}: the pick is far from the beacon, outside its marks`, () => {
				for (const at of SPOTS) {
					const h = pickHatch(sites, at);
					expect(h).not.toBeNull();
					const d = Math.hypot(h!.at.x - at.x, h!.at.z - at.z);
					expect(d).toBeGreaterThanOrEqual(HATCH.min);
					expect(d).toBeGreaterThan(BEACON.markRadius + 100);
					// The same city, the same pick.
					expect(pickHatch(hatchSites(city), at)).toEqual(h);
				}
			});
		}
}
