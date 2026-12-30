// The shoulder camera through every doorway of many Earth towns (#3305): roomClip.rooms*.sweep.test.ts have the rooms (#4032).
import { describe, expect, it } from 'vitest';
import { townLayout } from '../earth/town';
import { doorwayPasses } from './roomClip.checks';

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
