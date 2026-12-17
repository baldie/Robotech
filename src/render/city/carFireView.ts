// A car going up (#479), drawn: the fireball, its black smoke and the wreck
// burning out, from core/smoke/carFire's pool on the smoke view (#402, cel since #1303).
// One mesh, one draw call while anything burns, hidden (no draw call) after.
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import { claimFx } from '../../core/city/fxBudget';
import { createCarFires } from '../../core/smoke/carFire';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { CITY_SMOKE_LOOK, createSmokeView, type SmokeLook } from '../smokeView';
import type { CityLook } from './looks';

/**
 * Burning petrol and tyres: the evacuation's pastel smoke, gone sooty. Taste
 * call (colour-lighting): a guess, not yet seen by David.
 */
export const CAR_SMOKE_LOOK: Omit<SmokeLook, 'key' | 'haze' | 'hazeRange'> = {
	...CITY_SMOKE_LOOK,
	mid: [0.74, 0.73, 0.8],
	shade: [0.55, 0.54, 0.64],
	dark: [0.3, 0.29, 0.32]
};

export interface CarFireView {
	/** Its mesh, for the city's list: hidden while nothing burns. */
	readonly meshes: readonly import('@babylonjs/core/Meshes/mesh').Mesh[];
	/** Puffs at most: two triangles each, drawn only while something burns. */
	readonly triangles: number;
	/** A car blows at its base `at`: in the fire burning on it (`key`, #1853), if one is. */
	ignite(at: { readonly x: number; readonly y: number; readonly z: number }, key?: unknown): void;
	/** This frame, a car burning on its fuse (#1853, core says so): its fire held on it at its base `at`. */
	smoulder(key: unknown, at: { readonly x: number; readonly y: number; readonly z: number }): void;
	/** Every frame: `dtMs` of game time (0 while paused). */
	frame(dtMs: number): void;
	/** A new run: every fire out. */
	reset(): void;
	dispose(): void;
}

export function createCarFireView(
	scene: Scene,
	look: CityLook,
	{ lowPower }: { lowPower: boolean }
): CarFireView {
	const fires = createCarFires({ lowPower, rnd: seeded(479) });
	// Its share of the city's effects slice (#519).
	const triangles = claimFx('carFires', lowPower, 2 * fires.capacity);
	const view = createSmokeView(scene, 'Car fires', fires.capacity, {
		...CAR_SMOKE_LOOK,
		key: look.key,
		haze: look.haze,
		hazeRange: look.hazeRange
	});
	const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;
	let seconds = 0;
	return {
		meshes: [view.mesh],
		triangles,
		ignite(at, key) {
			fires.ignite(at, seconds, key);
		},
		smoulder(key, at) {
			fires.smoulder(key, at, seconds);
		},
		frame(dtMs) {
			const dt = dtMs / 1000;
			seconds += dt;
			if (!fires.busy && !view.drawn) return;
			fires.step(seconds, dt);
			view.frame(fires.system, seconds, budget);
		},
		reset() {
			fires.reset();
			view.frame(fires.system, seconds, budget);
		},
		dispose() {
			view.dispose();
		}
	};
}
