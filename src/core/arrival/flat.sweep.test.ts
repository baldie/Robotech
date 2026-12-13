/** Every city seed, many runs (#1177): flat.test.ts runs a sample. */
import { describe, expect, it } from 'vitest';
import { offFlatIn } from './flat.checks';

const RUNS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('every breach opens on flat hull in every city (#1177)', () => {
	for (let city = 1; city <= 40; city++)
		it(`city ${city}`, () => expect(offFlatIn(city, RUNS)).toEqual([]));
});
