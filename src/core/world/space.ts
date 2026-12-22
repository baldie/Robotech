import { sdf1bOpenProxies, sdf1bProxies } from '../collision/sdf1b';
import { OPEN_BOUNDS } from './bounds';
import { LAYER } from './layers';
import type { World } from './world';

/**
 * Space's one box set (#971 S1): the SDF-1's hull, sealed (HULL) and with the
 * breach's notch cut open (HULL_OPEN), the same boxes core/collision/sdf1b
 * measured from the bake. No bounds yet: an outer leash is a later slice.
 */
export interface SpaceWorld extends World {
	readonly biome: 'space';
}

const SPACE: SpaceWorld = {
	biome: 'space',
	boxes: [
		...sdf1bProxies.map((box) => ({ box, layers: LAYER.HULL })),
		...sdf1bOpenProxies.map((box) => ({ box, layers: LAYER.HULL_OPEN }))
	],
	bounds: OPEN_BOUNDS
};

/** Space's world: one, made at load, like the hull it holds. */
export function spaceWorld(): SpaceWorld {
	return SPACE;
}
