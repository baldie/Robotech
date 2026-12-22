import { describe } from 'vitest';
import { createInteriors } from '../city/interior';
import { macrossCity } from '../city/levels';
import { registerDrawnChecks } from './furniture.checks';

// Every building of two cities (#472): the sample's exhaustive case.
for (const seed of [1, 5]) {
	const city = macrossCity(seed);
	const interiors = createInteriors(city, 64);
	describe(`office furniture colliders, every building of city ${seed} (#1251)`, () => {
		registerDrawnChecks({
			city,
			interiorFor: (id) => interiors.interiorFor(id),
			ids: city.buildings.map((_, id) => id),
			minColliders: 10_000,
			timeout: 240_000
		});
	});
}
