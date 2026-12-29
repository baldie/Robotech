// Sweeps Earth town seeds for the Nature Biomes ring-by-ring dressing (#3407).
import { describe, expect, it } from 'vitest';
import { checkEarthNature } from './nature.checks';

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

describe('Earth town plants and rocks sweep (#3407)', () => {
	it.each(SEEDS)(
		'seed %i: all three rings clean, clear of doors, streets, trucks, garages and ways out',
		(seed) => {
			expect(checkEarthNature(seed)).toEqual([]);
		}
	);
});
