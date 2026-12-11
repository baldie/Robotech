import { describe, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { checkShopSigns } from './shopSigns.checks';

describe('one trade per shop building (#784)', () => {
	it('the stereo building signs only RADIO and the record store only RECORDS', () => {
		for (const seed of [100, 101, 102]) checkShopSigns(macrossCity(seed), `seed ${seed}`);
	});
});
