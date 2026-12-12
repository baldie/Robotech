import { describe, it } from 'vitest';
import { macrossCity } from './levels';
import { tramStairChecks } from './tramStair.checks';

/**
 * The tram stations' stairs (#932), on a sample of cities: every station's
 * switchback stair stays clear and the pilot walks up and down it. Every seed
 * is tramStair.sweep.test.ts.
 */
describe('the tram stations’ stairs (#932)', () => {
	for (const seed of [7, 3])
		it(`seed ${seed}: every station has a stair the pilot walks up to its platform`, () => {
			tramStairChecks(macrossCity(seed));
		});
});
