// A raid foe never touches down through the elevated tram beam (#2060): city 1
// here, two more in landingTram.sweep.test.ts.
import { describe, expect, it } from 'vitest';
import { beamChecks, occludersOf, top } from './landingTram.checks';
import { landingGround } from './raid';

describe('raid touchdown and the tram beam (#2060)', () => {
	it('the spot between the two beams in city 1 is no place to land', () => {
		const o = occludersOf(1);
		expect(landingGround(o, 104, -442, top)).toBeNull();
	});

	beamChecks([1]);
});
