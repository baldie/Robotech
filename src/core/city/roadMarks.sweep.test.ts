import { describe } from 'vitest';
import { roadMarkChecks } from './roadMarks.checks';

/** Every case of roadMarks.test.ts's sample (#1046, #472): seeds 0-39, each in its three cities. */
describe("the road's surfaces, every seed (#1046)", () => {
	roadMarkChecks(Array.from({ length: 40 }, (_, i) => i));
});
