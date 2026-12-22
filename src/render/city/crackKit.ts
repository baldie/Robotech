/**
 * Macross City's hop cracks (#804): the pool, the faces a landing can crack
 * (the city's collision boxes without the cars, with the sidewalks, lawns
 * and median, as the bullet holes', render/city/holeKit), what the ground is
 * (grass or concrete, core/city/surface) and the view, together. main.ts
 * fetches this the first time the run is in the city with "Hop cracks" on,
 * so a space run never downloads it.
 */
import type { Scene } from '@babylonjs/core/scene';
import { cityProxies } from '../../core/city/biome';
import { claimFx } from '../../core/city/fxBudget';
import { groundSlabs, slabBoxes } from '../../core/city/ground';
import type { CityLayout } from '../../core/city/layout';
import { groundSurface } from '../../core/city/surface';
import { scorchSurfaces } from '../../core/exhaust/scorch';
import {
	clearCracks,
	crackFeet,
	createCrackPool,
	CRACK_CAP,
	CRACK_CAP_LOW_POWER,
	type CrackPool
} from '../../core/guardian/hopCracks';
import type { Vec3 } from '../../core/math';
import { createCrackView, CRACK_LOOK, type CrackView } from '../crackView';
import { cityLookOf } from './haze';

export interface CrackKit {
	readonly pool: CrackPool;
	readonly view: CrackView;
	/**
	 * A Battloid landed a hop: its pivot, its soles' depth under it, its right,
	 * how fast it came down. `scale` overrides the size (Guardian's hard landing, #1243).
	 */
	land(
		at: Vec3,
		footHeight: number,
		right: Vec3,
		speed: number,
		now: number,
		scale?: number
	): number;
	/** Draws the marks at `now`, seconds on the cracks' clock. */
	frame(now: number): void;
	/** A new run: every mark gone. */
	clear(): void;
	dispose(): void;
}

export function createCrackKit(
	scene: Scene,
	layout: CityLayout,
	{ lowPower }: { lowPower: boolean }
): CrackKit {
	const cap = lowPower ? CRACK_CAP_LOW_POWER : CRACK_CAP;
	const pool = createCrackPool(cap);
	const slabs = groundSlabs(layout).flatMap((g) => slabBoxes(g));
	const surfaces = scorchSurfaces([...cityProxies(layout, [], { cars: false }), ...slabs]);
	const ground = (at: Vec3) => groundSurface(layout, at);
	// Two triangles a mark, every slot full: its share of the effects' slice (#519).
	claimFx('hopCracks', lowPower, 2 * cap);
	const view = createCrackView(scene, cap, {
		...CRACK_LOOK,
		hazeRange: cityLookOf(scene).hazeRange
	});
	return {
		pool,
		view,
		land(at, footHeight, right, speed, now, scale) {
			return crackFeet(pool, surfaces, at, footHeight, right, speed, now, ground, scale);
		},
		frame(now) {
			view.frame(pool, now);
		},
		clear() {
			clearCracks(pool);
			view.frame(pool, 0);
		},
		dispose() {
			view.dispose();
		}
	};
}
