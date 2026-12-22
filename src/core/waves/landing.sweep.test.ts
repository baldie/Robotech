/** Every city seed, many runs (#1033): landing.test.ts runs a sample. */
import { describe, expect, it } from 'vitest';
import { unlandable } from './landing.checks';

const RUNS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('a wave touches down on clear street in every city (#1033)', () => {
	for (let city = 1; city <= 12; city++)
		it(`city ${city}`, () => expect(unlandable(city, RUNS)).toEqual([]));
});
