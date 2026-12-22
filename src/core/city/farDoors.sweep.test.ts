import { describe } from 'vitest';
import { farDoorChecks } from './farDoors.checks';
import { macrossCity } from './levels';

describe('every building’s street doors from afar, every building of several cities (#923)', () => {
	const cases = [1, 5, 9].map((seed) => {
		const city = macrossCity(seed);
		return { city, ids: city.buildings.map((_, id) => id) };
	});
	farDoorChecks({ cases });
});
