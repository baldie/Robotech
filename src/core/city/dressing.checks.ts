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
import { doorRadius, dressCity, entryAprons } from './dressing';
import { doorwayAt } from './doorways';
import { isCar } from './kits';
import type { CityLayout } from './layout';
import { groundAt, levelsOf, tramStairRects } from './levels';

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
