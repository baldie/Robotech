// Dust trails (#3238, Experimental) drawn: the tail behind the Cyclone and the
// Invid on Earth's dry ground, from core/smoke/dustTrails' one pool, in the cel
// puff every smoke shares (#1303). One mesh, one draw call, hidden while no
// dust is up; its share of the effects' slice is claimed here (#519).
//
// Render only reads: where each one is comes from the run, between its steps.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import { claimFx } from '../../core/city/fxBudget';
import type { CityLayout } from '../../core/city/layout';
import { CYCLONE_SIZE, inArmour, standsArmoured, type Drive } from '../../core/drive';
import { atYard } from '../../core/earth/passage';
import { SCOUT, scoutUp, type Scout } from '../../core/earth/scout';
import type { Vec3 } from '../../core/math';
import {
	createDustTrails,
	dustClear,
	onStreet,
	type DustSource
} from '../../core/smoke/dustTrails';
import { noShadow } from '../shadowPolicy';
import { stormAir } from '../sky/stormAir';
import { stormShows } from '../sky/stormEdge';
import { createSmokeView, type SmokeLook } from '../smokeView';
import type { CityLook } from './looks';
import { createTyreMarks } from './tyreMarkView';

/**
 * The sand's own colour (land.ts), warm in shade, hardly inked, so it never
 * reads as smoke. Taste call (colour-lighting): a guess, not yet seen by David.
 */
export const DUST_TRAIL_LOOK: Omit<SmokeLook, 'key' | 'haze' | 'hazeRange'> = {
	lit: [0.95, 0.86, 0.7],
	mid: [0.89, 0.78, 0.6],
	shade: [0.78, 0.65, 0.48],
	dark: [0.88, 0.85, 0.8],
	rim: [0.7, 0.57, 0.41],
	rimStrength: 0.12
};

/** Screens of overdraw: under the smoke's own (core/smoke/system), since looking back is looking down the tail. */
const BUDGET = { desktop: 3, lowPower: 1.5 } as const;
/** How much of the air's haze it takes in the clear: less than all, so a far wave's dust stands out of it. */
const HAZED = 0.55;

export interface DustView {
	/** For the city's list. */
	readonly meshes: readonly Mesh[];
	/**
	 * This frame at `clock` (ms, the effects' own), `alpha` of the way through the
	 * step. `rider`: where the player's own is drawn, on a Cyclone or not.
	 */
	frame(
		drive: Drive | null | undefined,
		rider: { readonly position: Vec3; readonly facing: number } | null,
		scouts: readonly Scout[],
		alpha: number,
		clock: number,
		eye: Vec3
	): void;
	/** Whether `at` is a paved street, where a skid's boots (#3372) strike sparks and raise no dust. */
	paved(at: Vec3): boolean;
	/** Small puff of dust at Cyclone armour's feet on touchdown (#3695), `strength` 0..1 at `clock` (ms). */
	land(at: Vec3, strength: number, clock: number): void;
	/** A new run: none in the air. */
	reset(): void;
	dispose(): void;
}

/** A slide's dust against its speed's own (#3587). */
const FAN = 2;

/** Seconds between a knee's wisps (#4085). */
const SCUFF = 0.07;

/** Where a Cyclone's back wheel meets the ground. */
export const backWheel = ({ position: p, facing }: { position: Vec3; facing: number }): Vec3 => ({
	x: p.x - Math.sin(facing) * CYCLONE_SIZE.hd * 0.8,
	y: p.y,
	z: p.z - Math.cos(facing) * CYCLONE_SIZE.hd * 0.8
});

export function createDustView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	/**
	 * `trails`: the tails behind wheels and Invid (#3238). Off, only an armour's skid (#3372) raises any.
	 * `marks`: a sliding Cyclone's tyres (#3587) mark the road too.
	 * `knee`: where a rider's knee is on the road (#4085): a wisp off it, on sand and street alike.
	 */
	{
		lowPower,
		trails: tails = true,
		marks = false,
		knee = () => null
	}: { lowPower: boolean; trails?: boolean; marks?: boolean; knee?: () => Vec3 | null }
): DustView {
	const trails = createDustTrails(layout, { lowPower, rnd: seeded(3238) });
	claimFx('dustTrails', lowPower, 2 * trails.capacity);
	const view = createSmokeView(scene, 'Dust trails', trails.capacity, {
		...DUST_TRAIL_LOOK,
		key: look.key,
		haze: look.haze,
		hazeRange: look.hazeRange
	});
	noShadow([view.mesh], 'vfx');
	const tyres = marks ? createTyreMarks(scene, layout, { lowPower }) : null;
	const range = new Vector3();
	const budget = lowPower ? BUDGET.lowPower : BUDGET.desktop;
	let last = Number.NaN;
	let scuffed = 0;
	return {
		meshes: [view.mesh, ...(tyres?.meshes ?? [])],
		frame(drive, rider, scouts, alpha, clock, eye) {
			const now = clock / 1000;
			// The clock went back: a new run.
			if (now < last) {
				trails.reset();
				tyres?.reset();
			}
			tyres?.frame(drive, rider);
			const dt = now >= last ? Math.min(now - last, 0.25) : 0;
			last = now;
			const sources: DustSource[] = [];
			// On its wheels only: folded into armour (#2915) it runs on its feet.
			const rides = drive?.cls === 'cyclone' && rider && !drive.dead && !drive.air;
			// Skidding into its armour (#3372), it is raised at its boots.
			if (rides && drive.armour?.skid && standsArmoured(drive))
				sources.push({
					id: 'boots',
					at: rider.position,
					speed: Math.hypot(drive.vx, drive.vz),
					cyclone: true
				});
			// Sliding round (#3587), its whole side throws it up, as if it went faster: a fan.
			else if (tails && rides && drive.slide && !drive.slide.grips)
				sources.push({
					id: 'cyclone',
					at: rider.position,
					speed: Math.hypot(drive.vx, drive.vz) * FAN,
					cyclone: true,
					side: {
						x: Math.sin(rider.facing) * CYCLONE_SIZE.hd * 0.8,
						z: Math.cos(rider.facing) * CYCLONE_SIZE.hd * 0.8
					}
				});
			else if (tails && rides && !inArmour(drive))
				sources.push({
					id: 'cyclone',
					at: backWheel(rider),
					speed: Math.hypot(drive.vx, drive.vz),
					cyclone: true
				});
			const foes: Vec3[] = [];
			for (const s of scouts) {
				// A Shock Trooper (#3425) raises its own (./ridgeView).
				if (!scoutUp(s) || s.trooper) continue;
				const { position: a } = s.before;
				const { position: b } = s;
				const at = {
					x: a.x + (b.x - a.x) * alpha,
					y: a.y + (b.y - a.y) * alpha,
					z: a.z + (b.z - a.z) * alpha
				};
				foes.push({ ...at, y: at.y + SCOUT.size.y / 2 });
				// In the air it raises none (#3301).
				if (tails && s.flight?.phase !== 'air') sources.push({ id: s.id, at, speed: s.speed });
			}
			trails.step(now, dt, sources, eye);
			const down = rides ? knee() : null;
			scuffed = down ? scuffed + dt : 0;
			if (down && scuffed >= SCUFF) {
				scuffed = 0;
				trails.scuff(now, down);
			}
			if (!trails.busy && !view.drawn) return;
			// The storm's air is everyone's (#2899); short of it, a thinner one.
			const air = stormAir(eye.x, eye.z, look.hazeRange);
			const [near, far, most] = air.range;
			range.set(near, far, most * (HAZED + (1 - HAZED) * air.dust));
			view.material.setVector3('hazeRange', range);
			// A wave's own is lost out there as the wave is (#3445): it never stands up out of a clear horizon.
			const yard = atYard(eye.x, eye.z);
			view.frame(
				trails.system,
				now,
				budget,
				(p) => dustClear(p, eye, foes) * (yard ? 1 : stormShows(p, eye))
			);
		},
		paved: (at) => onStreet(layout, at),
		land(at, strength, clock) {
			const now = clock / 1000;
			if (now < last) {
				trails.reset();
				tyres?.reset();
				last = now;
			}
			trails.burst(now, at, strength);
		},
		reset() {
			trails.reset();
			tyres?.reset();
			view.mesh.isVisible = false;
		},
		dispose() {
			tyres?.dispose();
			view.dispose();
		}
	};
}
