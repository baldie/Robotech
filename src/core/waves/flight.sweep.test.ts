/** Every city seed, many runs (#1471): flight.test.ts flies a sample. */
import { describe, expect, it } from 'vitest';
import { roughFlights } from './flight.checks';

const RUNS = Array.from({ length: 12 }, (_, i) => i + 1);

describe('a raid flies in smoothly and lands on its spots in every city (#1471)', () => {
	for (let city = 1; city <= 12; city++)
		it(`city ${city}`, () => expect(roughFlights(city, RUNS)).toEqual([]), 120_000);
});
