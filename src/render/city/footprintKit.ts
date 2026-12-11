/**
 * Macross City's footprints (#839): the pool, the faces a foot can come down
 * on (the city's collision boxes without the cars, which are knocked about
 * and crushed, and with the raised ground: sidewalks, lawns, median) and the
 * view, together. main.ts fetches this the first time the run is in the city,
 * so a space run never downloads it.
 */
import type { Scene } from '@babylonjs/core/scene';
import { cityProxies } from '../../core/city/biome';
import { claimFx } from '../../core/city/fxBudget';
import { groundSlabs, slabBoxes } from '../../core/city/ground';
import type { CityLayout } from '../../core/city/layout';
import { scorchSurfaces } from '../../core/exhaust/scorch';
import {
	clearFootprints,
	createFootprintPool,
	FOOTPRINT_CAP,
	FOOTPRINT_CAP_LOW_POWER,
	layFootprint,
	type Footfall,
	type FootprintPool
} from '../../core/foes/footprints';
import { createFootprintView, FOOTPRINT_LOOK, type FootprintView } from '../footprintView';
import { CITY_LOOK } from './looks';

export interface FootprintKit {
	readonly pool: FootprintPool;
	readonly view: FootprintView;
	/** Feet come down: each leaves its print, at `now`. Returns how many did. */
	lay(falls: readonly Footfall[], now: number): number;
	/** Draws the prints at `now`, seconds on the prints' clock. */
	frame(now: number): void;
	/** A new run: every print gone. */
	clear(): void;
	dispose(): void;
}

export function createFootprintKit(
	scene: Scene,
	layout: CityLayout,
	{ lowPower }: { lowPower: boolean }
): FootprintKit {
	const cap = lowPower ? FOOTPRINT_CAP_LOW_POWER : FOOTPRINT_CAP;
	const pool = createFootprintPool(cap);
	// A cut slab (#664) as its strips, as the bullet holes take them.
	const slabs = groundSlabs(layout).flatMap((g) => slabBoxes(g));
	const surfaces = scorchSurfaces([...cityProxies(layout, [], { cars: false }), ...slabs]);
	// Two triangles a print, every slot full: its share of the effects' slice (#519).
	claimFx('footprints', lowPower, 2 * cap);
	const view = createFootprintView(scene, cap, {
		...FOOTPRINT_LOOK,
		hazeRange: CITY_LOOK.hazeRange
	});
	return {
		pool,
		view,
		lay(falls, now) {
			let n = 0;
			for (const f of falls) if (layFootprint(pool, surfaces, f, now)) n++;
			return n;
		},
		frame(now) {
			view.frame(pool, now);
		},
		clear() {
			clearFootprints(pool);
			view.frame(pool, 0);
		},
		dispose() {
			view.dispose();
		}
	};
}
