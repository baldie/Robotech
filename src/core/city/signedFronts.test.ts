import { describe, expect, it } from 'vitest';
import { checkSignedFronts, newSignTally, thinKinds } from './signedFronts.checks';
import { fitOf } from './shopFit';
import { cityLayout } from './simCity';

// A seeded sample of the city's signed lots (#472); signedFronts.sweep.test.ts looks behind every sign.
describe('behind a shop’s sign stands its kind’s floor, never an office (#1487)', () => {
	it('a sample of the city’s shopfront signs, plain lots and pre-built ones', () => {
		const bad: string[] = [];
		const tally = newSignTally();
		// The city as played: a sample of its signed lots, plain, corner, lobby or tall.
		checkSignedFronts(cityLayout('', 1), bad, tally, undefined, (id) => id % 10 === 0);
		// The walk-in pre-built buildings on (#1381): no lot of theirs carries a sign of the city's.
		const open = cityLayout('?prefabdoors=open', 1);
		checkSignedFronts(open, bad, newSignTally(), undefined, (id) => !!open.buildings[id]!.prefab);
		expect(open.buildings.some((b) => b.prefab?.open)).toBe(true);
		expect(bad).toEqual([]);
		// The signs' kinds show their fixtures behind most of them.
		// (The cassette's record store and radio shop keep their own dressing: no fit.)
		const all = [...tally.signs].filter(([k]) => fitOf(k).length).map(([, t]) => t);
		const seen = all.reduce((n, t) => n + t.seen, 0);
		expect(seen).toBeGreaterThan(30);
		expect(all.reduce((n, t) => n + t.fitted, 0)).toBeGreaterThan(seen * 0.75);
		expect([...tally.plans].some((p) => p.includes('corner'))).toBe(true);
		expect(thinKinds(tally, 0)).toEqual([]);
	});
});
