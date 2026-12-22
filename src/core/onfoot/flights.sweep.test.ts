// The exhaustive case behind flights.test.ts (#992, #472): every flight out of
// doors in every seed's city, at a jog and at a sprint, and every shape of
// flight inside the buildings of the first few. A building's flights repeat
// one plan (core/city/stairFrame) thousands of times over, and walking every
// one of them takes minutes a city: one of each shape stands for the rest.
// (Walked all at once, every flight of seeds 0 and 1, 11,698 of them, passed.)
import { describe, expect, it } from 'vitest';
import type { Flight } from '../world/flight';
import {
	expectSmoothClimb,
	flightCity,
	footWorldOf,
	indoorFlights,
	outdoorFlights,
	type Walkable
} from './flights.checks';

const SEEDS = Array.from({ length: 16 }, (_, i) => i);
const INDOOR_SEEDS = [0, 1, 2, 3];

/** A flight's shape: its run, rise, width and risers, wherever it stands. */
const shapeOf = (f: Flight) =>
	[Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]), f.y1 - f.y0, f.width, f.steps, f.slab ?? 0]
		.map((v) => v.toFixed(2))
		.join(',');

describe('every flight of every city climbs smoothly (#992)', () => {
	for (const seed of SEEDS)
		it(`seed ${seed}: every flight out of doors, and inside, one of each shape`, () => {
			const layout = flightCity(seed);
			const world = footWorldOf(layout);
			const out = outdoorFlights(layout);
			expect(out.length).toBeGreaterThan(0);
			for (const w of out) {
				expectSmoothClimb(world, w);
				expectSmoothClimb(world, w, true);
			}
			if (!INDOOR_SEEDS.includes(seed)) return;
			const shapes = new Map<string, Walkable>();
			for (const w of indoorFlights(
				world,
				layout.buildings.map((_, i) => i)
			))
				if (!shapes.has(shapeOf(w.flight))) shapes.set(shapeOf(w.flight), w);
			expect(shapes.size).toBeGreaterThan(1);
			for (const w of shapes.values()) {
				expectSmoothClimb(world, w);
				expectSmoothClimb(world, w, true);
			}
		}, 120_000);
});
