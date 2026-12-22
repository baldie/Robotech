/**
 * Macross City's wreck scorch (#788): the pool, the faces a wreck can come
 * down on (the city's collision boxes without the cars, which are knocked
 * about and blown up, and with the raised ground: sidewalks, lawns, median)
 * and the view, together. main.ts fetches this the first time the run is in
 * the city, so a space run never downloads it.
 */
import type { Scene } from '@babylonjs/core/scene';
import { cityProxies } from '../../core/city/biome';
import { claimFx } from '../../core/city/fxBudget';
import { groundSlabs, slabBoxes } from '../../core/city/ground';
import type { CityLayout } from '../../core/city/layout';
import {
	clearWreckScorch,
	createWreckScorchPool,
	layWreckScorch,
	WRECK_SCORCH_CAP,
	WRECK_SCORCH_CAP_LOW_POWER,
	type WreckScorchPool
} from '../../core/combat/wreckScorch';
import { scorchSurfaces } from '../../core/exhaust/scorch';
import type { Vec3 } from '../../core/math';
import { createWreckScorchView, WRECK_SCORCH_LOOK, type WreckScorchView } from '../wreckScorchView';
import { cityLookOf } from './haze';

export interface WreckScorchKit {
	readonly pool: WreckScorchPool;
	readonly view: WreckScorchView;
	/**
	 * Foes brought down at `at` leave their marks under them, at `now`, each
	 * `half` metres across by half (a foe's by default; a car's, #1044, smaller).
	 * Returns how many did.
	 */
	lay(at: readonly Vec3[], now: number, half?: number): number;
	/** Draws the marks at `now`, seconds on the scorch clock. */
	frame(now: number): void;
	/** A new run: every mark gone. */
	clear(): void;
	dispose(): void;
}

export function createWreckScorchKit(
	scene: Scene,
	layout: CityLayout,
	{ lowPower }: { lowPower: boolean }
): WreckScorchKit {
	const cap = lowPower ? WRECK_SCORCH_CAP_LOW_POWER : WRECK_SCORCH_CAP;
	const pool = createWreckScorchPool(cap);
	// A cut slab (#664) as its strips, as the bullet holes take them.
	const slabs = groundSlabs(layout).flatMap((g) => slabBoxes(g));
	const surfaces = scorchSurfaces([...cityProxies(layout, [], { cars: false }), ...slabs]);
	// Two triangles a mark, every slot full: its share of the effects' slice (#519).
	claimFx('wreckScorch', lowPower, 2 * cap);
	const view = createWreckScorchView(scene, cap, {
		...WRECK_SCORCH_LOOK,
		hazeRange: cityLookOf(scene).hazeRange
	});
	return {
		pool,
		view,
		lay(at, now, half) {
			let n = 0;
			for (const p of at) if (layWreckScorch(pool, surfaces, p, now, half)) n++;
			return n;
		},
		frame(now) {
			view.frame(pool, now);
		},
		clear() {
			clearWreckScorch(pool);
			view.frame(pool, 0);
		},
		dispose() {
			view.dispose();
		}
	};
}
