// Ceiling dust (#806), drawn: the few trickles that sift from the ceiling
// round the pilot indoors when the building shakes, from core/onfoot/ceilingDust's
// pool, and the showers a foe's feet shake loose over a player underground
// (#2460), on the smoke view (#402, cel since #1303). One mesh, one draw call
// while any dust is in the air, hidden (no draw call) after. Its share of the effects' slice
// is claimed here (#519).
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import { claimFx } from '../../core/city/fxBudget';
import type { Interior } from '../../core/city/interior';
import type { CityLayout } from '../../core/city/layout';
import type { Vec3 } from '../../core/math';
import type { Stomp } from '../../core/body/stomp';
import { createCeilingDust, dustSpots, tricklesFor } from '../../core/onfoot/ceilingDust';
import { overheadShowers, undergrounds } from '../../core/onfoot/overheadDust';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { createSmokeView, type SmokeLook } from '../smokeView';
import type { CityLook } from './looks';
import { RUIN_SMOKE_LOOK } from './ruinView';

/**
 * Plaster dust, the pale of the interior's ceiling: the ruins' dust (#454),
 * a shade lighter and with less rim, so it reads soft, not inked. Taste call
 * (colour-lighting): a guess, not yet seen by David.
 */
export const CEILING_DUST_LOOK: Omit<SmokeLook, 'key' | 'haze' | 'hazeRange'> = {
	...RUIN_SMOKE_LOOK,
	lit: [0.97, 0.95, 0.91],
	mid: [0.9, 0.87, 0.83],
	shade: [0.78, 0.75, 0.76],
	rimStrength: 0.25
};

export interface CeilingDustView {
	/** Its mesh, for the city's list: hidden while no dust falls. */
	readonly meshes: readonly Mesh[];
	/** Puffs at most: two triangles each, drawn only while dust falls. */
	readonly triangles: number;
	/**
	 * The building round a pilot whose feet are at `feet`, looking along
	 * `facing` (radians on the ground plane), shook by `amp` (the graze
	 * jolt's metres): trickles by how hard. Outdoors, nothing. Returns the
	 * trickles' spots.
	 */
	shake(feet: Vec3, facing: number, amp: number): readonly Vec3[];
	/**
	 * The foes' feet that came down this step (#2460), over a player whose
	 * body is at `at`: a shower from the ceiling under each one overhead, in
	 * the tunnel, a bunker or a hangar's hall. Anywhere else, nothing.
	 * Returns how many fell.
	 */
	footfalls(at: Vec3, stomps: readonly Stomp[]): number;
	/** Every frame: `dtMs` of game time (0 while paused). */
	frame(dtMs: number): void;
	/** A new run: no dust in the air. */
	reset(): void;
	dispose(): void;
}

export function createCeilingDustView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{
		lowPower,
		inside
	}: {
		lowPower: boolean;
		/** A building's inside if it is built and held (the foot world's stream), else null. */
		inside: (id: number) => Interior | null;
	}
): CeilingDustView {
	const dust = createCeilingDust({ lowPower, rnd: seeded(806) });
	const spotRnd = seeded(8060);
	// Its share of the city's effects slice (#519).
	const triangles = claimFx('ceilingDust', lowPower, 2 * dust.capacity);
	const view = createSmokeView(scene, 'Ceiling dust', dust.capacity, {
		...CEILING_DUST_LOOK,
		key: look.key,
		haze: look.haze,
		hazeRange: look.hazeRange
	});
	const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;
	const spaces = undergrounds(layout);
	let seconds = 0;
	return {
		meshes: [view.mesh],
		triangles,
		shake(feet, facing, amp) {
			const n = tricklesFor(amp, lowPower);
			const spots = dustSpots(layout, feet, facing, n, spotRnd, inside);
			if (spots.length) dust.sift(spots, seconds);
			return spots;
		},
		footfalls(at, stomps) {
			const showers = overheadShowers(spaces, at, stomps, lowPower);
			if (showers.length) dust.shower(showers, seconds);
			return showers.length;
		},
		frame(dtMs) {
			const dt = dtMs / 1000;
			seconds += dt;
			if (!dust.busy && !view.drawn) return;
			dust.step(seconds, dt);
			view.frame(dust.system, seconds, budget);
		},
		reset() {
			dust.reset();
			view.frame(dust.system, seconds, budget);
		},
		dispose() {
			view.dispose();
		}
	};
}
