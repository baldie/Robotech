/**
 * Macross City's bullet holes (#483): the pool, the faces a round can mark
 * (the city's collision boxes without the cars, which are knocked about and
 * blown up, and with the sidewalks, lawns and median), what the ground is (grass or concrete, core/city/surface) and
 * the view, together. main.ts fetches this the first time a round lands in
 * the city, so a space run never downloads it.
 */
import type { Scene } from '@babylonjs/core/scene';
import { box } from '../../core/collision/proxy';
import { cityProxies } from '../../core/city/biome';
import { claimFx } from '../../core/city/fxBudget';
import { groundSlabs } from '../../core/city/ground';
import type { CityLayout } from '../../core/city/layout';
import { groundSurface } from '../../core/city/surface';
import { scorchSurfaces } from '../../core/exhaust/scorch';
import {
	clearHoles,
	createHolePool,
	HOLE_CAP,
	HOLE_CAP_LOW_POWER,
	layHoles,
	type HolePool,
	type HoleShot
} from '../../core/gun/holes';
import type { Vec3 } from '../../core/math';
import { createHoleView, HOLE_LOOK, type HoleView } from '../holeView';
import { CITY_LOOK } from './looks';

export interface HoleKit {
	readonly pool: HolePool;
	readonly view: HoleView;
	/** Rounds fired this frame that will land in the city. */
	shoot(shots: readonly HoleShot[], now: number): void;
	/** Draws the marks at `now`, seconds on the holes' clock. */
	frame(now: number): void;
	/** A new run: every mark gone. */
	clear(): void;
	dispose(): void;
}

export function createHoleKit(
	scene: Scene,
	layout: CityLayout,
	{ lowPower }: { lowPower: boolean }
): HoleKit {
	const cap = lowPower ? HOLE_CAP_LOW_POWER : HOLE_CAP;
	const pool = createHolePool(cap);
	// The city's boxes without its cars, and the raised ground over the road.
	const slabs = groundSlabs(layout).map((g) =>
		box(
			{ x: (g.x0 + g.x1) / 2, y: (g.y0 + g.y1) / 2, z: (g.z0 + g.z1) / 2 },
			{ x: (g.x1 - g.x0) / 2, y: (g.y1 - g.y0) / 2, z: (g.z1 - g.z0) / 2 }
		)
	);
	const surfaces = scorchSurfaces([...cityProxies(layout, [], { cars: false }), ...slabs]);
	const ground = (at: Vec3) => groundSurface(layout, at);
	// Two triangles a mark, every slot full: its share of the effects' slice (#519).
	claimFx('bulletHoles', lowPower, 2 * cap);
	const view = createHoleView(scene, cap, { ...HOLE_LOOK, hazeRange: CITY_LOOK.hazeRange });
	return {
		pool,
		view,
		shoot(shots, now) {
			if (shots.length) layHoles(pool, surfaces, shots, now, ground);
		},
		frame(now) {
			view.frame(pool, now);
		},
		clear() {
			clearHoles(pool);
			view.frame(pool, 0);
		},
		dispose() {
			view.dispose();
		}
	};
}
