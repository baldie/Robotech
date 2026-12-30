/**
 * The hand blaster's page wiring (#2896): its bolt and its flash, its sound,
 * its sight, and a word on the body for a headless check. Render only reads
 * what the step says (`RunStep.blaster`) and the run's record of it.
 *
 * Made the first time a run has one (`RunRules.blaster`), so Macross City
 * builds none of it.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { EarthShotWeapon } from '../core/audio/riderLaser';
import type { Vec3 } from '../core/math';
import { createBlaster, type BlasterShot, type BlasterTuning } from '../core/onfoot/blaster';
import type { Run, RunStep } from '../core/run';
import { createBlasterSight, type BlasterSight } from '../ui/hud/blasterSight';
import {
	createGunView,
	DAMAGE_TRACERS,
	GUN_LOOK,
	type GunLook,
	type GunView,
	type GunViewOptions
} from './gun';

/** The gun pod's fire at a hand's size (taste:colour-lighting, a guess not yet seen by David): the same amber, so it reads as yours. */
export const HAND_LOOK: GunLook = {
	...GUN_LOOK,
	tracerLength: 1.6,
	tracerWidth: 0.045,
	flashRadius: 0.2,
	flashMs: 50,
	impactRadius: 0.28,
	hitRadius: 0.45
};

/** Which Earth gun fired and its bought upgrade level (0..3, #3469). */
export interface BlasterShotSound {
	readonly weapon: EarthShotWeapon;
	readonly level: number;
}

export interface BlasterWireDeps {
	readonly scene: Scene;
	readonly gunFx: GunViewOptions;
	readonly sound: {
		blaster(shot?: BlasterShotSound): void;
		overheat(): void;
		dry(): void;
	};
}

export function wireBlaster({ scene, gunFx, sound }: BlasterWireDeps) {
	let made: { readonly bolts: GunView; readonly sight: BlasterSight } | null = null;
	/** Shots since the last frame: each leaves the gun where that frame draws it (#3245). */
	const shots: BlasterShot[] = [];
	return {
		/** What the step's shot looks and sounds like. */
		step(blaster: RunStep['blaster'], shotSound?: BlasterShotSound) {
			if (!blaster) return;
			const { shot, cue } = blaster;
			if (shot) {
				shots.push(shot);
				sound.blaster(shotSound ?? { weapon: blaster.saddle ? 'saddle' : 'blaster', level: 0 });
			}
			if (cue === 'overheat') sound.overheat();
			else if (cue === 'dry') sound.dry();
		},
		/**
		 * Each frame, the pilot drawn: `sighted` while they could fire, `eye` the one that
		 * draws, `muzzle` the gun's as drawn, or null for where core has it.
		 */
		frame(
			run: Pick<Run, 'blaster'>,
			tuning: BlasterTuning | null | undefined,
			sighted: boolean,
			dtMs: number,
			eye: Vec3,
			pixel: number,
			muzzle: Vec3 | null,
			/** Earth weapon upgrade level (0..3, #3439): changes shot colours like the city's gun (#1822). */
			level = 0
		) {
			if (tuning)
				made ??= {
					bolts: createGunView(scene, HAND_LOOK, gunFx),
					sight: createBlasterSight(
						document,
						document.querySelector('#sight')?.parentElement ?? document.body
					)
				};
			if (!made) return;
			const t = DAMAGE_TRACERS[level] ?? DAMAGE_TRACERS[0]!;
			made.bolts.tint(t.rim, t.core);
			const now = run.blaster ?? (tuning ? createBlaster(tuning) : null);
			made.sight.update(sighted ? now : null);
			for (const shot of shots.splice(0)) made.bolts.fire([shot], muzzle ?? shot.from);
			made.bolts.frame(dtMs, eye, pixel);
			const said = now
				? `${now.fired}:${now.gun.level.toFixed(1)}:${now.gunLocked ? 'hot' : 'ok'}`
				: '';
			if ((document.body.dataset['blaster'] ?? '') !== said)
				document.body.dataset['blaster'] = said;
		},
		reset() {
			shots.length = 0;
			made?.bolts.reset();
		}
	};
}
