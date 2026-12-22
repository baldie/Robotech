// The whole frame-budget sweep with the kits (#318): the heaviest seeds, with
// the city's levels (#297), desktop and low power, every 60 m of the city. Slow (seconds),
// so it runs with the asset tier, not in the edit loop; kit.test.ts holds the
// worst frame it found.
import { describe, expect, it } from 'vitest';
import { LINE, worstFrame } from './budgetSweep';

describe('the frame budget with the kits, swept', () => {
	for (const evacuation of [false, true])
		for (const lowPower of [false, true])
			it(`stays under the line: ${lowPower ? 'low power' : 'desktop'}${evacuation ? ', evacuation signs on (#336)' : ''}`, () => {
				for (const seed of [29, 27, 11]) {
					const worst = worstFrame(seed, lowPower, 'grid', 60, evacuation);
					expect(worst.triangles, `seed ${seed} at ${worst.at.join(', ')}`).toBeLessThan(
						lowPower ? LINE.lowPower : LINE.desktop
					);
				}
			});
});
