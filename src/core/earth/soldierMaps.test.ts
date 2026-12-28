// A house's map is worked out a little a tick (#3569), and nothing a Soldier does hangs on what was worked out before.
import { describe, expect, it } from 'vitest';
import { SOLDIER, stepSoldier } from './soldier';
import { goOn, openTown, sentIn, waysOf } from './soldierIndoors.checks';
import { coldTown, hears, largestShare } from './soldierMaps.checks';
import { STEP_MS } from '../loop';

const SEED = 5;
const { layout } = openTown(SEED);
/** The largest built one, a shop, the smallest home, and one with a stair. */
const SAMPLE = [5, 1, 7, 19];

describe("a house's map, worked out as a Soldier hears somebody in it (#3569)", () => {
	it.each(SAMPLE.flatMap((id) => [false, true].map((wrecked) => [id, wrecked] as const)))(
		'is never more than a tenth of it a step (house %i, wrecked: %s)',
		(id, wrecked) => expect(largestShare(SEED, id, wrecked)).toBeLessThan(0.1)
	);

	it('is the same run whether or not the map was worked out before', () => {
		for (const id of SAMPLE) {
			const w = coldTown(SEED);
			const cold = hears(w, SEED, id, 12).states;
			expect(hears(w, SEED, id, 12).states).toEqual(cold);
			expect(hears(openTown(SEED), SEED, id, 12).states).toEqual(cold);
		}
	});

	it('is the same whatever had come down in the run it was first worked out in', () => {
		// The run before: every other house down.
		for (const id of layout.buildings.keys()) {
			const w = coldTown(SEED);
			hears(w, SEED, id, 4, { fallen: (b) => b !== id });
			const { doors, lookouts } = waysOf(w, id);
			const fresh = waysOf(openTown(SEED), id);
			expect(doors, `house ${id}`).toEqual(fresh.doors);
			expect(lookouts, `house ${id}`).toEqual(fresh.lookouts);
		}
	});

	it('is done before its arm comes down, so its crowd is sent to the doors', () => {
		for (const id of SAMPLE) {
			const s = hears(coldTown(SEED), SEED, id, SOLDIER.point.raiseMs / 1000).states.at(-1)!;
			expect(s.soldier!.search?.house).toBe(id);
		}
	});

	it('keeps to the way it knows while its furniture is thrown about, then takes the new one', () => {
		const w = coldTown(SEED);
		const house = 19;
		const inside = goOn(
			sentIn(w, house, waysOf(w, house).lookouts[0]!),
			w,
			30,
			null,
			(x) => w.indoors!.at(x.scout.position) === house
		).s;
		let s = inside;
		for (let t = 0; t < 120; t++) {
			s = stepSoldier(s, null, w, STEP_MS, { wrecked: () => true }).scout;
			expect(s.soldier!.search?.house, `step ${t}`).toBe(house);
		}
		expect(s.soldier!.search!.wrecked).toBe(true);
	});
});
