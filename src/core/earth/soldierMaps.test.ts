// A house's map is worked out a little a tick (#3569): soldierMaps.same.test.ts has what that must not change.
import { describe, expect, it } from 'vitest';
import { largestShare, SAMPLE, SEED } from './soldierMaps.checks';

describe("a house's map, worked out as a Soldier hears somebody in it (#3569)", () => {
	it.each(SAMPLE.flatMap((id) => [false, true].map((wrecked) => [id, wrecked] as const)))(
		'is never more than a tenth of it a step (house %i, wrecked: %s)',
		(id, wrecked) => expect(largestShare(SEED, id, wrecked)).toBeLessThan(0.1)
	);
});
