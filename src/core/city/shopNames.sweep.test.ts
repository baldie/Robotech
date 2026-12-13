// The exhaustive case behind shopNames.test.ts (#472, #1094).
import { describe, it } from 'vitest';
import { cityLayout } from './layout';
import { macrossCity } from './levels';
import { checkShopNames } from './shopNames.checks';

describe('one shop name per building in every city (#1094)', () => {
	it('every shopfront sign over a building reads the same name, in the same style', () => {
		for (let seed = 100; seed < 130; seed++) {
			checkShopNames(cityLayout(seed), `cityLayout(${seed})`);
			checkShopNames(macrossCity(seed, { tunnel: true }), `macrossCity(${seed})`);
		}
	}, 600_000);
});
