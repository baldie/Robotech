// The beacon plants only on an open roof (#1096): the exhaustive sweep of
// roofs.test.ts's sample (#472), every roof-exit building of many cities.
import { describe } from 'vitest';
import { macrossCity } from '../city/levels';
import { openRoofChecks, roofExits } from './roofs.checks';

describe('the beacon plants only on an open roof (#1096), every roof exit', () => {
	for (const seed of [1, 2, 3, 5, 42])
		for (const tunnel of [false, true]) {
			const city = macrossCity(seed, { tunnel });
			openRoofChecks(`city ${seed}${tunnel ? ' (tunnel)' : ''}`, city, roofExits(city, true));
		}
});
