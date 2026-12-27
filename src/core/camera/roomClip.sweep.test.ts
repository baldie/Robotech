// The shoulder camera kept in the pilot's room (#3288): every house of many Earth towns.
import { describe, expect, it } from 'vitest';
import { townLayout } from '../earth/town';
import { throughWalls } from './roomClip.checks';

describe('the eye never leaves the room for the next one, in every house (#3288)', () => {
	for (let seed = 1; seed <= 12; seed++)
		it(`town ${seed}`, () => {
			const { poses, bad } = throughWalls(townLayout(seed), {
				houses: 1,
				step: 0.6,
				yaws: 16,
				pitches: [-1.2, -0.5, 0, 0.6]
			});
			expect(poses).toBeGreaterThan(100_000);
			expect(bad.slice(0, 5), `${bad.length} of ${poses} poses`).toEqual([]);
		}, 180_000);
});
