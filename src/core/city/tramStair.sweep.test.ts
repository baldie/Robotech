import { describe, it } from 'vitest';
import { macrossCity } from './levels';
import { tramStairChecks } from './tramStair.checks';

/** tramStair.test.ts on every seed the levels test covers (#932). */
describe('the tram stations’ stairs, every seed (#932)', () => {
	for (let seed = 0; seed < 16; seed++)
		it(`seed ${seed}`, () => {
			tramStairChecks(macrossCity(seed));
		});
});
