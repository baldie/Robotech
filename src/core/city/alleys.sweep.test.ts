import { describe, expect, it } from 'vitest';
import {
	ALLEY_FRAME,
	alleyCity,
	backs,
	capped,
	clear,
	doors,
	grounded,
	kinds,
	panes,
	windowsClear,
	worstAdded
} from './alleys.checks';

// The exhaustive case behind alleys.test.ts (#1216, #472): every seed's city on
// both tiers. Not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('the alleys and building backs on every city (#1216)', () => {
	for (let seed = 0; seed < 12; seed++)
		for (const lowPower of [false, true])
			it(`seed ${seed}${lowPower ? ', low power' : ''}`, () => {
				const c = alleyCity(seed, lowPower);
				expect([
					...kinds(c),
					...doors(c),
					...panes(c),
					...backs(c),
					...grounded(c),
					...clear(c),
					...capped(c),
					...windowsClear(c)
				]).toEqual([]);
				expect(worstAdded(c, 15).triangles).toBeLessThan(ALLEY_FRAME);
			}, 120_000);
});
