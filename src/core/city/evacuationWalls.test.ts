import { describe } from 'vitest';
import { evacuationWallChecks } from './evacuationWalls.checks';
import { macrossCity } from './levels';

// One seeded city (#950); evacuationWalls.sweep.test.ts runs several.
describe('the evacuation’s things stay off the shopfronts, one city', () => {
	evacuationWallChecks({ cities: [macrossCity(5)], minThings: 20 });
});
