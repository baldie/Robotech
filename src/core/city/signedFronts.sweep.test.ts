import { describe, expect, it } from 'vitest';
import { checkSignedFronts, newSignTally, thinKinds } from './signedFronts.checks';
import { SIGN_LABELS } from './layout';
import { cityLayout } from './simCity';

// Every shopfront sign of the city on several seeds (#1487, #472): the sample is signedFronts.test.ts.
describe('behind every shop’s sign stands its kind’s floor, never an office (#1487)', () => {
	for (const seed of [1, 2, 3])
		it(`seed ${seed}: every sign, every kind, plain lots and pre-built`, () => {
			const bad: string[] = [];
			const tally = newSignTally();
			checkSignedFronts(cityLayout('', seed), bad, tally);
			const open = cityLayout('?prefabdoors=open', seed);
			checkSignedFronts(open, bad, newSignTally(), undefined, (id) => !!open.buildings[id]!.prefab);
			expect(bad.slice(0, 20)).toEqual([]);
			// Every kind is signed somewhere, and shows its own fixtures behind most of its signs
			// (a kind whose whole fit is one counter, a bank's, behind about three in four).
			expect(SIGN_LABELS.filter((k) => !tally.signs.has(k))).toEqual([]);
			expect(thinKinds(tally, 2 / 3)).toEqual([]);
			expect([...tally.plans].some((p) => p.includes('corner'))).toBe(true);
		}, 180_000);
});
