// The exhaustive case behind shopRoofs.test.ts (#472, #893).
import { describe, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { checkShopRoofs } from './shopRoofs.checks';

describe('every shop billboard stands on a flat roof (#893)', () => {
	it('no billboard building has a slanted part, in 60 cities', () => {
		for (let seed = 0; seed < 60; seed++) checkShopRoofs(macrossCity(seed), `seed ${seed}`);
	}, 600_000);
});
