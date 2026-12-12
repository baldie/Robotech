import { describe } from 'vitest';
import { roadMarkChecks } from './roadMarks.checks';

/** The road's own surfaces (#1046): a sample of seeds here; roadMarks.sweep.test.ts every seed of its list. */
describe("the road's surfaces (#1046)", () => {
	roadMarkChecks([3]);
});
