// The one placement validator's run over every registered placer (#971 S6),
// shared by two test files (#472):
//
//   placement.test.ts         one seeded city, a sample of its buildings'
//                             insides, in `npm run ci:fast`;
//   placement.sweep.test.ts   six cities, every building's inside in two of
//                             them, in `npm test`, `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { checkSite, describe as line } from './placement';
import {
	PLACERS,
	placementCity,
	type Placer,
	type PlacementCity,
	type PlacerName
} from './placers';

export interface PlacementChecks {
	readonly seeds: readonly number[];
	/** Every `every`th building's inside. */
	readonly every: number;
	/** The cities the inside placers (`inside`) run on; all of `seeds` when absent. */
	readonly insideSeeds?: readonly number[];
	readonly timeout?: number;
}

export function placementChecks({ seeds, every, insideSeeds, timeout }: PlacementChecks): void {
	const cities = new Map<number, PlacementCity>();
	const city = (seed: number) => {
		let c = cities.get(seed);
		if (!c) cities.set(seed, (c = placementCity(seed)));
		return c;
	};
	for (const name of Object.keys(PLACERS) as PlacerName[])
		it(
			`${name} (#${PLACERS[name].issue}): everything it places keeps its rules`,
			() => {
				const bad: string[] = [];
				let placed = 0;
				const placer: Placer = PLACERS[name];
				for (const seed of placer.inside && insideSeeds ? insideSeeds : seeds) {
					const sites = PLACERS[name].sites(city(seed), { every });
					for (const s of sites) {
						placed += s.items.length;
						bad.push(...checkSite(s).map(line));
					}
				}
				expect(bad.slice(0, 20), `${bad.length} placement failures`).toEqual([]);
				// Never passes on nothing: every placer places something in the sample.
				expect(placed).toBeGreaterThan(0);
			},
			timeout
		);
}
