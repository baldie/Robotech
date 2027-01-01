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
import type { Drive } from '../../core/drive';
import { atYard } from '../../core/earth/passage';
import { SCOUT, scoutUp, type Scout } from '../../core/earth/scout';
import type { Vec3 } from '../../core/math';
import { looseBikes, raisedBy } from '../../core/smoke/dustRaised';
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
		eye: Vec3,
		more?: {
			/** Cyclones that roll on with nobody on them, by `loose`, where the Invid go by their dust (#4065). */
			readonly loose?: ReturnType<typeof looseBikes>;
			/** The staged ride into the Earth town (#4337, `RIDE_DUST`). */
			readonly ride?: boolean;
		}
	): void;
	/** For `frame`: the core's own word on which do. */
	readonly loose: typeof looseBikes;
	/** Whether `at` is a paved street, where a skid's boots (#3372) strike sparks and raise no dust. */
	paved(at: Vec3): boolean;
	/** Small puff of dust at Cyclone armour's feet on touchdown (#3695), `strength` 0..1 at `clock` (ms). */
	land(at: Vec3, strength: number, clock: number): void;
	/** A new run: none in the air. */
	reset(): void;
	dispose(): void;
}

/**
 * The staged ride (#4337), seen from ahead of the rider with an Invid right behind: the
 * Cyclone's tail as if it went this many times as fast, or there is hardly any at a ride's
 * pace, and a spray off its back wheel, as thick as a slide's (#3587), at so many times;
 * and no more of it thinned before the Invid than leaves this share (in play, nearly
 * all of it is: there it may not hide one). That only while the eye is on it: `seen`,
 * the cosine of how far off the middle of the picture it is, from gone to there. Guesses (taste: pacing), not yet seen by David.
 */
const RIDE_DUST = { as: 2, spray: 1.5, keep: 0.25, seen: [0.68, 0.85] } as const;

/** Seconds between a knee's wisps (#4085). */
const SCUFF = 0.07;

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
	const ahead = new Vector3();
	/** The least of a puff the ride shows, whatever it hides (`RIDE_DUST`): all of it once none of `foes` is in the picture. */
	const rideKeeps = (eye: Vec3, foes: readonly Vec3[]): number => {
		scene.activeCamera?.getDirectionToRef(Vector3.Forward(), ahead);
		const { keep, seen } = RIDE_DUST;
		const most = foes.reduce((m, f) => {
			const [x, y, z] = [f.x - eye.x, f.y - eye.y, f.z - eye.z];
			return Math.max(m, (x * ahead.x + y * ahead.y + z * ahead.z) / (Math.hypot(x, y, z) || 1));
		}, -1);
		const k = Math.min(1, Math.max(0, (most - seen[0]) / (seen[1] - seen[0])));
		return 1 + (keep - 1) * k;
	};
	let last = Number.NaN;
	let scuffed = 0;
	return {
		meshes: [view.mesh, ...(tyres?.meshes ?? [])],
		frame(drive, rider, scouts, alpha, clock, eye, { loose = [], ride = false } = {}) {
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
			const raised = drive && rider && raisedBy(drive, rider.position, rider.facing);
			// The trails off, only an armour's skid (#3372) raises any, at its boots.
			if (raised && (tails || raised.from === 'boots'))
				sources.push({
					id: raised.from === 'boots' ? 'boots' : 'cyclone',
					at: raised.at,
					speed: raised.speed * (ride ? RIDE_DUST.as : 1),
					cyclone: true,
					...(raised.side ? { side: raised.side } : {})
				});
			if (ride && tails && raised?.from === 'wheel')
				sources.push({
					id: 'spray',
					at: raised.at,
					speed: raised.speed * RIDE_DUST.spray,
					cyclone: true,
					side: { x: 0, z: 0 }
				});
			if (tails)
				for (const { id, raised: r } of loose)
					sources.push({
						...{ id: `loose:${id}`, at: r.at, speed: r.speed, cyclone: true },
						...(r.side ? { side: r.side } : {})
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
			const rides = drive?.cls === 'cyclone' && rider && !drive.dead && !drive.air;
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
			const least = ride ? rideKeeps(eye, foes) : 0;
			view.frame(
				trails.system,
				now,
				budget,
				(p) => Math.max(least, dustClear(p, eye, foes)) * (yard ? 1 : stormShows(p, eye))
			);
		},
		loose: looseBikes,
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
