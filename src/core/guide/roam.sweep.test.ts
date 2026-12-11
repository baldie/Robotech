/** Every city seed, flyer and walker, two moods (#691): roam.test.ts runs a sample. */
import { describe, expect, it } from 'vitest';
import { DWELL_MS, HAVOC_SHARE, spread, STREETS } from './roam.checks';

describe('the city intruder spreads its havoc over every city (#691)', () => {
	for (let seed = 1; seed <= 12; seed++)
		it(`city ${seed}`, () => {
			for (const walker of [false, true])
				for (const salt of [0, 1]) {
					const s = spread(seed, walker, salt, 5);
					const what = `city ${seed} ${walker ? 'walker' : 'flyer'} salt ${salt}`;
					expect(s.unaware, what).toBe(true);
					expect(s.dwellMs, what).toBeLessThanOrEqual(DWELL_MS);
					expect(s.streets, what).toBeGreaterThanOrEqual(STREETS);
					expect(s.havocShare, what).toBeLessThanOrEqual(HAVOC_SHARE);
				}
		});
});
