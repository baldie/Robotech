// The shoulder camera kept in the pilot's room (#3288): every house of many Earth towns.
import { describe, expect, it } from 'vitest';
import { townLayout } from '../earth/town';
import { doorwayPasses, throughWalls } from './roomClip.checks';

describe('the eye never leaves the room for the next one, in every house (#3288)', () => {
	for (let seed = 1; seed <= 8; seed++)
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

describe('the eye never jumps as the pilot walks through a doorway, in every house (#3305)', () => {
	for (let seed = 1; seed <= 8; seed++)
		for (const backwards of [false, true])
			it(`town ${seed}, ${backwards ? 'backwards' : 'forwards'}`, () => {
				const { passes, worst, bad } = doorwayPasses(townLayout(seed), 1, backwards, 1);
				expect(passes).toBeGreaterThan(500);
				expect(
					bad.slice(0, 5),
					`${bad.length} of ${passes} passes, the worst ${worst.toFixed(2)} m`
				).toEqual([]);
			}, 180_000);
});
