import { describe, expect, it } from 'vitest';
import { expectSignBands, newTally, shopSignsOf, signCity } from './signBands.checks';

// The exhaustive case behind signBands.test.ts (#1386, #472): every shop sign
// of a dozen cities. Not in ci:fast; `npm test`, `npm run ci` and CI's sweeps run it.
describe('shop signs off the windows on every city (#1386)', () => {
	const tally = newTally();
	for (let seed = 0; seed < 12; seed++)
		it(`seed ${seed}`, () => {
			const city = signCity(seed);
			expectSignBands(city, shopSignsOf(city.before), tally);
		}, 300_000);
	it('every kind of move happens somewhere in the sweep', () => {
		for (const m of ['clear', 'band', 'nearest', 'shrunk', 'kept'] as const)
			expect(tally.moves.get(m) ?? 0, m).toBeGreaterThan(0);
	});
});
