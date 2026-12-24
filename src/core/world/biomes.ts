import type { CityLayout } from '../city/layout';
import type { Biome } from '../city/pick';
import { OPEN_BOUNDS } from './bounds';
import { cityWorld } from './city';
import { spaceWorld } from './space';
import type { World } from './world';

/**
 * Every biome's world (#971 S1), by biome. A `Record` over `Biome`, so a new
 * biome is a compile error until it says how its world is built, and the
 * tests that iterate `BIOMES` then hold it to the same rules.
 */
const BUILDERS: { readonly [B in Biome]: (layout: CityLayout) => World } = {
	space: () => spaceWorld(),
	city: (layout) => cityWorld(layout),
	// The Earth town (#2889). STUB: nothing in it, and no ground under it, yet.
	earth: () => ({ biome: 'earth', boxes: [], bounds: { ...OPEN_BOUNDS, floorAt: () => NaN } })
};

/** Every biome, in a fixed order. */
export const BIOMES = Object.keys(BUILDERS) as Biome[];

/** `biome`'s world; `layout` is the city's, read only by biomes that have one. */
export function worldOf(biome: Biome, layout: CityLayout): World {
	return BUILDERS[biome](layout);
}
