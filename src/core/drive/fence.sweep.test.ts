import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { drivingStock } from '../net/cityRules';
import { defaultGrazeTuning } from '../collision/graze';
import { drivableCars } from './drive';
import { driveFence, fencedAt } from './fence';

// The exhaustive case behind fence.test.ts's seed 5 (#810, #472): on every
// seed's city, desktop and low power, no drivable car is parked on a lawn, a
// stair or inside a building, so getting in never shoves a car off its spot.
describe('no drivable car parked on a fence, every city (#810)', () => {
	for (let seed = 0; seed < 8; seed++)
		for (const lowPower of [false, true])
			it(`seed ${seed}${lowPower ? ', low power' : ''}`, () => {
				const sim = citySim(`?biome=city&cityseed=${seed}`, seed, {
					lowPower,
					graze: defaultGrazeTuning
				});
				const fence = driveFence(sim.layout);
				const inside = drivableCars(drivingStock(sim))
					.filter((c) => fencedAt(fence, c.x, c.z, c.y))
					.map((c) => `${c.id} ${c.item} at ${c.x.toFixed(1)},${c.z.toFixed(1)}`);
				expect(inside).toEqual([]);
			}, 180_000);
});
