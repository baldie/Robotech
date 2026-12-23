// The slower cases of switches.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { citySim } from './simCity';
import { SEED, planned, tvsIn, sample } from './switches.checks';

describe("a city's switches are its own (#1980)", () => {
	it('building a second city with ?tvs=off and ?glassfix=off changes nothing in the first', () => {
		const first = sample('', SEED);
		const floors = first.map(planned);
		expect(floors.reduce((n, f) => n + tvsIn(f), 0)).toBeGreaterThan(0);
		// The second city, as a host process with two worlds would build it.
		citySim('?tvs=off&glassfix=off', SEED + 1, { lowPower: true, graze: defaultGrazeTuning });
		// The first city's insides planned again, from scratch: the same panes and the same floors.
		const again = sample('', SEED);
		expect(JSON.stringify(again)).toBe(JSON.stringify(first));
		expect(again.map(planned)).toEqual(floors);
	});
});
