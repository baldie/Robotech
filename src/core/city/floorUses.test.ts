import { describe, expect, it } from 'vitest';
import { byArchetype, checkFloorUses, newUseTally, OFFICE_USES } from './floorUses.checks';
import { createInteriors } from './interior';
import type { Archetype } from './layout';
import { macrossCity } from './levels';

// A small, seeded sample of floorUses.sweep.test.ts (#1313, #472): one floor of
// each archetype in the first 80 buildings, a different plan each, furnished as
// every office use.
const city = macrossCity(5);
const interiors = createInteriors(city, 64);
const inside = (id: number) => interiors.interiorFor(id);
const floors = byArchetype(city, inside, 1, 80);
const archetypes = [...new Set(floors.map((f) => f.archetype))] as Archetype[];
const sample = archetypes.map((a, i) => {
	const own = floors.filter((f) => f.archetype === a);
	return own[i % own.length]!;
});

describe('a plan x room use x archetype sample, furnished (#1313)', () => {
	it('covers every archetype and several plans', () => {
		expect(archetypes.length).toBe(7);
		const plans = new Set(sample.map((s) => inside(s.id).floors[s.k]!.plan));
		expect(plans.size).toBeGreaterThanOrEqual(4);
	});

	it('keeps every door reaching the stair and every doorway, landing and street door clear', () => {
		const bad: string[] = [];
		const tally = newUseTally();
		for (const { id, archetype, k } of sample)
			checkFloorUses(city, inside(id), archetype, bad, tally, [k]);
		expect(bad).toEqual([]);
		expect(tally.combos.size).toBe(sample.length * OFFICE_USES.length);
		expect(tally.doors).toBeGreaterThan(100);
	});
});
