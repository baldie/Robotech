import { describe } from 'vitest';
import { solidsSample } from './solids.checks';

/** Every case of solids.test.ts's sample (#1012, #472): the dressing solid to the pilot in many more cities. */
describe('the city dressing is solid to the pilot, every city (#1012)', () => {
	for (const seed of [1, 2, 3, 4, 5, 11, 31, 42, 318, 1012, 1138]) solidsSample(seed);
});
