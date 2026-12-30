// Nothing a Soldier does hangs on what was worked out of a house's map before (#3569). These passed before it was sliced too.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { isRuinId } from './ruinPlans';
import { SOLDIER, stepSoldier } from './soldier';
import { goOn, openTown, sentIn, waysOf } from './soldierIndoors.checks';
import { coldTown, hears, SAMPLE, SEED } from './soldierMaps.checks';

const { layout } = openTown(SEED);

describe("what a house's map being worked out by the tick leaves as it was (#3569)", () => {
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
		for (const [id, b] of layout.buildings.entries()) {
			if (b.prefab && isRuinId(b.prefab.id)) continue;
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
