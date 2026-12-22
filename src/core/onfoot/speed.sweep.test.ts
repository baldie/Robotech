import { describe } from 'vitest';
import { macrossCity } from '../city/levels';
import { speedChecks } from './speed.checks';

// Every building of city 1 (#1008, #472): every 20th of the insides' thin
// boxes (most are a stair ramp's slices, which are climbed and left out),
// against speed.test.ts's three buildings in more detail.
const city = macrossCity(1, { hull: false });
describe('the pilot at speed never passes a wall, anywhere (#1008)', () => {
	speedChecks({
		city,
		ids: city.buildings.map((_, id) => id),
		every: 20,
		phases: [0.02, 0.52],
		along: [0.3],
		timeout: 180_000
	});
});
