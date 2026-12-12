import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/layout';
import { withLevels } from '../city/levels';
import { cityWorld } from './city';
import { BIOMES, worldOf } from './biomes';
import { crossings } from './occlusion.checks';

/**
 * The sweep behind occlusion.matrix.test's sample (#971 S2, #472): every box
 * of every biome's world on several city seeds, with and without the levels,
 * crossed by every line use and a blast.
 */
const SEEDS = [1, 2, 3, 7, 11, 42];

describe('every box stops what MASKS says (#971 S2 sweep)', () => {
	it.each(BIOMES)('the %s world, seed 7', (biome) => {
		const world = worldOf(biome, cityLayout(7));
		expect(
			crossings(
				world,
				world.boxes.map((_, k) => k)
			)
		).toEqual([]);
	});

	it.each(SEEDS)('the city with its levels, seed %i', (seed) => {
		const world = cityWorld(withLevels(cityLayout(seed)));
		expect(
			crossings(
				world,
				world.boxes.map((_, k) => k)
			)
		).toEqual([]);
	});
});
