import { describe, expect, it } from 'vitest';
import { byArchetype, checkFloorUses, newUseTally } from './floorUses.checks';
import { createInteriors } from './interior';
import { macrossCity } from './levels';

// Every archetype x plan city 5 has, three floors of each, as every office use
// (#1313): the exhaustive case behind floorUses.test.ts's sample. About 35 s.
const city = macrossCity(5);
const interiors = createInteriors(city, 64);

describe('every plan x room use x archetype, furnished (#1313)', () => {
	it('keeps every door reaching the stair and every doorway, landing and street door clear', () => {
		const bad: string[] = [];
		const tally = newUseTally();
		const inside = (id: number) => interiors.interiorFor(id);
		for (const { id, archetype, k } of byArchetype(city, inside, 3))
			checkFloorUses(city, inside(id), archetype, bad, tally, [k]);
		expect(bad).toEqual([]);
		// Six plans (the depots' bunkers apart) x seven uses x seven archetypes.
		expect(tally.combos.size).toBeGreaterThanOrEqual(250);
		expect(tally.doors).toBeGreaterThan(5000);
	}, 600_000);
});
