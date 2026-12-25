import { describe, expect, it } from 'vitest';
import { deckSpots, landings, salvos, takeOffs } from './bossOverhead.checks';
import { rulesFor } from './unstick.checks';

/** The boss by every deck of four cities (#3104): the sample is bossOverhead.test.ts. */
describe('the boss under and over every deck (#3104)', () => {
	for (const seed of [3, 7, 11, 23])
		it(`city ${seed}: no jump taking off, landing or firing`, { timeout: 120_000 }, () => {
			const rules = rulesFor(seed);
			const spots = deckSpots(rules);
			const up = takeOffs(spots, rules);
			expect(up.tried).toBeGreaterThan(50);
			expect(up.jumped).toEqual([]);
			expect(up.stayed).toEqual([]);
			const down = landings(spots, rules);
			expect(down.jumped).toEqual([]);
			expect(down.landed).toBeGreaterThan(0);
			const fired = salvos(spots, rules);
			expect(fired.jumped).toEqual([]);
			expect(fired.stayed).toEqual([]);
		});
});
