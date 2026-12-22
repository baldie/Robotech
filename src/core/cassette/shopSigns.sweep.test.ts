// The exhaustive case behind shopSigns.test.ts (#472, #784).
import { describe, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { checkShopSigns } from './shopSigns.checks';

describe('one trade per shop building in every city (#784)', () => {
	it('the stereo building signs only RADIO and the record store only RECORDS', () => {
		for (let seed = 100; seed < 130; seed++) checkShopSigns(macrossCity(seed), `seed ${seed}`);
	}, 600_000);
});
