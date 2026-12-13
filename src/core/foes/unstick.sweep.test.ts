import { describe, expect, it } from 'vitest';
import { fits, foeAt, play, ROLES, rulesFor, snagSpots, WORST_MS } from './unstick.checks';

/**
 * Every kind dropped at the spots that snag (#1104), building corners, the
 * low things' edges, under the decks, over a few cities: none stays stuck
 * longer than the watchdog's tiers take. The fast sample is unstick.test.ts.
 */
describe('no foe stays stuck at a snag spot (#1104)', () => {
	it.each([7, 11, 23])('city %i', (seed) => {
		const rules = rulesFor(seed);
		const spots = snagSpots(rules, 12);
		const tiers = [0, 0, 0, 0];
		for (const role of ROLES)
			for (const s of spots) {
				if (!fits(role, s, rules)) continue;
				const trace = play(foeAt(role, s, rules, s.x | 0), rules, 15);
				expect(
					trace.stuckMs,
					`${role} at ${s.x.toFixed(0)}, ${s.z.toFixed(0)}`
				).toBeLessThanOrEqual(WORST_MS);
				trace.foe.stuck?.counts.forEach((c, k) => (tiers[k]! += c));
			}
		// Never so boxed in it has to be retired: a snap always finds a spot.
		expect(tiers[3]).toBe(0);
	});
});
