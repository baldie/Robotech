// Sweeps Earth town seeds for the Nature Biomes ring-by-ring dressing (#3407).
import { describe, expect, it } from 'vitest';
import { checkEarthNature } from './nature.checks';

// The first twenty, and those a review found flowers by a Flower of Life or a tree near the mesa road in,
// and some where low power's lamps and bins once moved a log.
const SEEDS = [...Array.from({ length: 20 }, (_, i) => i + 1), 34, 60, 95, 102, 2119, 2171];

describe('Earth town plants and rocks sweep (#3407)', () => {
	it.each(SEEDS)(
		'seed %i: all three rings clean, clear of doors, streets, trucks, garages and ways out',
		(seed) => {
			expect(checkEarthNature(seed)).toEqual([]);
		}
	);
});
