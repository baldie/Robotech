// The shoulder camera kept in the pilot's room (#3288): every house of many Earth towns, 5 to 8 of 8 here; roomClip.doorways.sweep.test.ts has the doorways (#4032).
import { describe, expect, it } from 'vitest';
import { townLayout } from '../earth/town';
import { throughWalls } from './roomClip.checks';

describe('the eye never leaves the room for the next one, in every house (#3288)', () => {
	for (let seed = 5; seed <= 8; seed++)
		it(`town ${seed}`, () => {
			const { poses, bad } = throughWalls(townLayout(seed), {
				houses: 1,
				step: 0.8,
				yaws: 12,
				pitches: [-0.6, 0, 0.6]
			});
			expect(poses).toBeGreaterThan(100_000);
			expect(bad.slice(0, 5), `${bad.length} of ${poses} poses`).toEqual([]);
		}, 180_000);
});
