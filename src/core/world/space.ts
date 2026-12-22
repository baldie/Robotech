import { spaceHull } from '../deckGear';
import { OPEN_BOUNDS } from './bounds';
import { LAYER } from './layers';
import type { World } from './world';

/**
 * Space's one box set (#971 S1): the SDF-1's hull, sealed (HULL) and with the
 * breach's notch cut open (HULL_OPEN), the same boxes core/collision/sdf1b
 * measured from the bake, and the hardware on the Prometheus's deck (#2457,
 * core/deckGear) with each. No bounds yet: an outer leash is a later slice.
 */
export interface SpaceWorld extends World {
	readonly biome: 'space';
}

let space: SpaceWorld | null = null;

/** Space's world: one, made on first use, like the hull it holds. */
export function spaceWorld(): SpaceWorld {
	if (!space) {
		const { sealed, open } = spaceHull();
		space = {
			biome: 'space',
			boxes: [
				...sealed.map((box) => ({ box, layers: LAYER.HULL })),
				...open.map((box) => ({ box, layers: LAYER.HULL_OPEN }))
			],
			bounds: OPEN_BOUNDS
		};
	}
	return space;
}
