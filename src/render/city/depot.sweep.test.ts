import { describe } from 'vitest';
import { depotCostChecks } from './depot.checks';

// The spread of cities behind depot.test.ts's two heaviest (#446, #472): about
// 2 s a city, too slow for ci:fast (#1118).
describe('the depots’ cost, more cities (#446)', () => {
	depotCostChecks([2, 27, 0, 7]);
});
