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

describe('the evacuation checkpoints (#1211)', () => {
	for (const [seed, lowPower] of [[3, false]] as const)
		it(`stand at every road exit of city ${seed}${lowPower ? ' on low power' : ''}, whole, with a way past, moving nothing`, () => {
			const c = checkpointCity(seed, lowPower);
			expect(c.on.checkpoints.length).toBeGreaterThan(8);
			expect([...missing(c), ...whole(c), ...wayPast(c), ...clear(c), ...movesNothing(c)]).toEqual(
				[]
			);
			// The street doors and the highway's deck; the tunnel's mouths stand open, the
			// cars driving (#1246, standard since #1385; closed with `driving: false`, below).
			expect(new Set(c.on.checkpoints.map((k) => k.site))).toEqual(new Set(['door', 'highway']));
		}, 60_000);
});
