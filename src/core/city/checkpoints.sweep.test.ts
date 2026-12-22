import { describe, expect, it } from 'vitest';
import { checkpointCity, clear, missing, movesNothing, wayPast, whole } from './checkpoints.checks';

// The exhaustive case behind checkpoints.test.ts (#1211, #472): every seed's
// city on both tiers, each built as the game builds it (core/city/simCity). Not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('the evacuation checkpoints on every city (#1211)', () => {
	for (let seed = 0; seed < 12; seed++)
		for (const lowPower of [false, true])
			it(`seed ${seed}${lowPower ? ', low power' : ''}`, () => {
				const c = checkpointCity(seed, lowPower, true);
				expect([
					...missing(c),
					...whole(c),
					...wayPast(c),
					...clear(c),
					...movesNothing(c)
				]).toEqual([]);
			}, 120_000);
});
