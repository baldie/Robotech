// The slower cases of ruinContents.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { bayCandidates } from '../spare/bays';
import { macrossCity } from './levels';

describe('the spare’s bay (#451) and the rubble (#531)', () => {
	it('opens only on the street: never in a building’s lot, so rubble never covers it', () => {
		for (const seed of [1, 5, 12]) {
			const c = macrossCity(seed);
			for (const b of bayCandidates(c))
				for (const building of c.buildings) {
					const l = building.lot;
					expect(b.x > l.x0 && b.x < l.x1 && b.z > l.z0 && b.z < l.z1).toBe(false);
				}
		}
	});
});
