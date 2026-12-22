import { describe, expect, it } from 'vitest';
import { breachCases, dioramaFaults } from './diorama.checks';

// Every city seed in range, each with a spread of raid seeds (#1398): the
// exhaustive case behind diorama.test.ts's sample.
const CITIES = Array.from({ length: 24 }, (_, i) => i);
const RAIDS = [1, 2, 3, 5, 8, 13, 21, 34];

describe('the space diorama behind every breach, every seed (#1398)', () => {
	it.each(CITIES)('city %s, every raid seed and wave', (city) => {
		const faults = RAIDS.flatMap((raid) => breachCases(city, raid)).flatMap(dioramaFaults);
		expect(faults).toEqual([]);
	});
});
