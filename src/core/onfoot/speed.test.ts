import { describe } from 'vitest';
import { macrossCity } from '../city/levels';
import { speedChecks } from './speed.checks';

// A sample (#472): three buildings' thin walls and rails,
// every few; speed.sweep.test.ts fires at all of them.
describe('the pilot at speed never passes a wall (#1008)', () => {
	speedChecks({
		city: macrossCity(1, { hull: false }),
		ids: [0, 14, 23],
		every: 2,
		phases: [0.02, 0.27, 0.52, 0.77],
		along: [0, 0.6]
	});
});
