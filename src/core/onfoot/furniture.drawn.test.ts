import { describe } from 'vitest';
import { createInteriors } from '../city/interior';
import { macrossCity } from '../city/levels';
import { registerDrawnChecks } from './furniture.checks';

// A seeded sample (#472): small, tall and every plan, and a shop floor.
const city = macrossCity(1, { avenue: false, hull: false });
const interiors = createInteriors(city, 64);

describe('office furniture colliders, a sample (#1251)', () => {
	registerDrawnChecks({
		city,
		interiorFor: (id) => interiors.interiorFor(id),
		ids: [0, 1, 2, 14, 23, 50, 120],
		minColliders: 100
	});
});
