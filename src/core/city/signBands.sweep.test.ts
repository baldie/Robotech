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
	it('every kind of move happens somewhere in the sweep, and most signs end off the glass', () => {
		// 'band' (whole, over the shopfront) is rare: that band is about 1.3 m clear, the signs 1.6 to 2.6.
		for (const m of ['clear', 'nearest', 'shrunk', 'kept'] as const)
			expect(tally.moves.get(m) ?? 0, m).toBeGreaterThan(0);
		expect(tally.over.after).toBeLessThan(tally.over.before / 2);
	});
});
