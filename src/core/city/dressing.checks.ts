// The ways in stay open (#1045, the spec's slice 2), shared by two test files (#472):
//
//   dressing.test.ts        one seeded city, in `npm run ci:fast`;
//   dressing.sweep.test.ts  six cities, the exhaustive sweep, in `npm test`,
//                           `npm run ci` and CI's `ci` job.
//
// Both tiers, with the packs' props: nothing the dressing stands on the ground
// is in a doorway's way out, on a ramp's or stair's apron, or on the tram's
// stairs. (Footbridges land in buildings' walls, #996: they have no feet on
// the ground to keep clear.)
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { carOverlaps, doorRadius, dressCity, entryAprons } from './dressing';
import { doorwayAt } from './doorways';
import { groundTop } from './ground';
import { isCar, itemSize } from './kits';
import type { CityLayout } from './layout';
import { groundAt, levelsOf, tramStairRects } from './levels';
import { itemsOf } from './streetProps';

export interface DressingClearChecks {
	readonly cities: readonly CityLayout[];
	/** The fewest ground props the check must have met, so it never passes on nothing. */
	readonly minProps: number;
}

export function dressingClearChecks({ cities, minProps }: DressingClearChecks): void {
	it('stands nothing in a doorway, an apron or the tram’s stairs, on either tier', () => {
		const offenders: string[] = [];
		let props = 0;
		for (const city of cities) {
			const ways = [...entryAprons(city), ...tramStairRects(levelsOf(city).tram, 1)];
			for (const lowPower of [false, true])
				for (const p of dressCity(city, { lowPower })) {
					// The cars keep to the road (aprons.sweep.test.ts holds them); the rest on the ground.
					if (isCar(p.item) || p.y > groundAt(city, p.x, p.z) + 2) continue;
					props++;
					const r = doorRadius(p);
					const at = `seed ${city.seed}${lowPower ? ' low' : ''} ${p.item} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`;
					if (doorwayAt(city, p.x, p.z, r)) offenders.push(`${at}: in a doorway`);
					if (
						ways.some((q) => p.x > q.x0 - r && p.x < q.x1 + r && p.z > q.z0 - r && p.z < q.z1 + r)
					)
						offenders.push(`${at}: on a way up`);
				}
		}
		expect(offenders.slice(0, 10)).toEqual([]);
		expect(props).toBeGreaterThanOrEqual(minProps);
	});
}

/**
 * Every bus shelter and vending machine stands on the pavement (#4412): none
 * with its middle or a corner out on the road or over a terrace's edge, and
 * none in a building's lot. They were hung off a lamp by a run along the kerb,
 * which near a block's end came out on the cross street.
 */
export function pavementChecks(cities: readonly CityLayout[], minProps: number): void {
	it('stands every bus shelter and vending machine on the pavement, clear of the buildings', () => {
		const items = new Set<string>([...itemsOf('shelter'), ...itemsOf('vending')]);
		const offenders: string[] = [];
		let props = 0;
		for (const city of cities)
			for (const p of dressCity(city, { lowPower: false })) {
				if (!items.has(p.item)) continue;
				props++;
				const at = `seed ${city.seed} ${p.item} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`;
				const [w, , d] = itemSize(p.item);
				const cos = Math.cos(p.yaw),
					sin = Math.sin(p.yaw);
				const off = [
					[0, 0],
					[-1, -1],
					[-1, 1],
					[1, -1],
					[1, 1]
				].some(([i, k]) => {
					const a = (i! * w) / 2,
						b = (k! * d) / 2;
					const top = groundTop(city, p.x + a * cos + b * sin, p.z - a * sin + b * cos);
					return top <= 0 || Math.abs(top - p.y) > 1e-6;
				});
				if (off) offenders.push(`${at}: off the pavement`);
				if (city.buildings.some((b) => carOverlaps(p, b.lot)))
					offenders.push(`${at}: in a building`);
			}
		expect(offenders).toEqual([]);
		expect(props).toBeGreaterThanOrEqual(minProps);
	});
}
