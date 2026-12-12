// The exhaustive case behind flights.test.ts (#992, #472): every flight of
// every seed's city, out of doors and in every building, walked up and down.
import { describe, expect, it } from 'vitest';
import {
	expectSmoothClimb,
	flightCity,
	footWorldOf,
	indoorFlights,
	outdoorFlights
} from './flights.checks';

const SEEDS = Array.from({ length: 16 }, (_, i) => i);

describe('every flight of every city climbs smoothly (#992)', () => {
	for (const seed of SEEDS)
		it(`seed ${seed}: every flight, out of doors and inside, at a jog and at a sprint`, () => {
			const layout = flightCity(seed);
			const world = footWorldOf(layout);
			const all = [
				...outdoorFlights(layout),
				...indoorFlights(
					world,
					layout.buildings.map((_, i) => i)
				)
			];
			expect(all.length).toBeGreaterThan(0);
			for (const w of all) {
				expectSmoothClimb(world, w);
				expectSmoothClimb(world, w, true);
			}
		}, 300_000);
});
