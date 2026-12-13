import { describe, it } from 'vitest';
import { expectTakesFire } from './acUnitHits.checks';
import { acCity } from './acUnits.checks';

// The exhaustive case behind acUnitHits.test.ts (#1124, #472): every unit of
// every seed's city takes fire. Not in ci:fast; `npm test`, `npm run ci` and
// CI's `ci` job run it.
describe('the air conditioners take fire on every city (#1124)', () => {
	for (let seed = 0; seed < 12; seed++)
		it(`seed ${seed}`, () => {
			const city = acCity(seed);
			expectTakesFire(city, city.desktop);
		}, 300_000);
});
