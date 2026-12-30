// Air conditioners on the walls (#1060, standard, `?acunits=off` the kill
// switch), drawn: core/city/acUnits says where each hangs and how it falls;
// this instances them (kitView.ts InstanceSet, as the street's props), poses
// the ones that let go, and kicks up a puff of dust where each lands, on the
// wounded smoke's puffs (core/smoke/puffs, render/smoke: the touchdown's dust
// in main.ts, #1033). Its crunch is David's car crumple (core/audio/city 'car'),
// heard through `heard`.
//
// One draw call for the units within reach (core/city/budget REACH, 90 m on a
// desktop, as the facade relief: past it the painted wall is all there is),
// 72 triangles each, and one for the dust while it hangs. The units are
// placed once their sealed kit has opened (render/sealedModel), off the boot's
// path: a building hurt before then keeps its units, none being up yet.
//
// Under fire (#1124, core/city/acUnitHits): a round that strikes a unit stops
// there with a spark (the car hit's, render/graze via main.ts), a small puff
// and the car hit's clank (core/audio/city 'carHit'); a few, a missile's burst
// or a heavy foot close by, and it lets go with the wound's fall.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { AcUnitHits } from '../../core/city/acUnitHits';
import { attachmentsOf } from '../../core/city/attachments';
import { AcUnits, acUnits, AC_UNITS, writeAcUnit, type AcUnit } from '../../core/city/acUnits';
import type { BreakCause } from '../../core/city/breakables';
import type { Shot } from '../../core/gun/gun';
import { GATHER_SLACK, reachOf } from '../../core/city/budget';
import type { CityLayout } from '../../core/city/layout';
import type { FloorIndex } from '../../core/collision/floor';
import type { CityHeard } from '../../core/audio/city';
import type { Vec3 } from '../../core/math';
import { clearPuffs, createPuffs, emitPuff, type SmokeTuning } from '../../core/smoke/puffs';
import { WORLD_GROUP } from '../groups';
import { createSmokeView } from '../smoke';
import { InstanceSet, loadKit } from './kitView';
import type { CityLook } from './looks';

/**
 * The puff a unit throws up as it smashes on the sidewalk: the touchdown's
 * dust (#1033) at a unit's size. Taste call (colour-lighting, pacing): a guess,
 * not yet seen by David.
 */
export const AC_DUST: SmokeTuning = {
	lifeMs: 1100,
	spacing: 0,
	capacity: 24,
	radius: [0.5, 2.2],
	rise: 1.2
};
/** A landing's puffs: this many, round it on plan, this far out (m). */
const DUST_RING = { puffs: 3, radius: 0.7 } as const;
/**
 * The puff a round knocks off a unit (#1124): small and quick. Taste call
 * (colour-lighting, pacing): a guess, not yet seen by David.
 */
export const AC_HIT_PUFF: SmokeTuning = {
	lifeMs: 600,
	spacing: 0,
	capacity: 16,
	radius: [0.15, 0.7],
	rise: 0.8
};
/** A hit's puff stands this far out of the unit's face (m), toward the gun. */
const PUFF_OUT = 0.15;

export interface AcUnitView {
	/** Parent of the instances: enabled with the city. */
	readonly root: Mesh;
	/** Settles once the units are up, or failed to load: the visual capture waits on it with the props. */
	readonly ready: Promise<void>;
	/** The units placed (empty until `ready`). */
	units(): readonly AcUnit[];
	/** Building `id` badly hurt at `since` (s, the ruins’ clock), its last hit at `hit`; `now`, where a page only then sees it (#3986). */
	wound(id: number, hit: Vec3 | null, since: number, now?: number): void;
	/** Building `id` coming down: its units go with it. */
	fell(id: number): void;
	/**
	 * The gun's rounds this step, fired from `from` (#1124): each that strikes
	 * a unit still on its wall lands on it instead, and wears it down. The rest
	 * pass unchanged (the same array when none is stopped).
	 */
	shoot(from: Vec3, shots: readonly Shot[]): readonly Shot[];
	/** A hit on the street (#1124): a missile's burst or a heavy foot close by shakes units loose. */
	hit(cause: BreakCause, at: Vec3, strength?: number, delayMs?: number): void;
	/** Where rounds struck units since the last call, once each: a spark at each. */
	takeSparks(): Vec3[];
	/** Every frame, the ruins' clock (s): the falling units moved on, the dust laid where they land. */
	frame(now: number): void;
	/** What landed since the last call, as heard from `eye`: each one's crunch. */
	heard(eye: Vec3): CityHeard[];
	/** A new run: every unit back on its wall. */
	reset(): void;
	dispose(): void;
}

export function createAcUnitView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{ lowPower, floor }: { lowPower: boolean; floor: FloorIndex }
): AcUnitView {
	const root = new Mesh('AC units', scene);
	root.renderingGroupId = WORLD_GROUP;
	root.isPickable = false;
	let core: AcUnits | null = null;
	let hits: AcUnitHits | null = null;
	let sparks: Vec3[] = [];
	let clanks: Vec3[] = [];
	let set: InstanceSet | null = null;
	let disposed = false;
	let clock = 0;
	let landed: AcUnit[] = [];
	const gathered = new Vector3(Infinity, 0, 0);
	const eye = new Vector3();
	const puffs = createPuffs(lowPower ? { ...AC_DUST, capacity: 12 } : AC_DUST);
	const dust = createSmokeView(scene, puffs);
	const knocks = createPuffs(lowPower ? { ...AC_HIT_PUFF, capacity: 8 } : AC_HIT_PUFF);
	const knockDust = createSmokeView(scene, knocks);
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	const only = new Set([AC_UNITS.item]);

	const ready = loadKit(scene, 'acunit')
		.then((sources) => {
			if (disposed) return;
			const units = acUnits(layout, floor, { lowPower });
			core = new AcUnits(layout, units, attachmentsOf(layout));
			hits = new AcUnitHits(core);
			const placed = core;
			set = new InstanceSet(
				scene,
				sources,
				units.map((u) => u.placement),
				{
					name: 'AC units',
					look,
					parent: root,
					shaded: true,
					reach: (item) => reachOf(item, lowPower)
				}
			);
			set.setPoser((p, out, at) => {
				if (!placed.count) return false;
				const u = placed.unitOf(p);
				return u ? writeAcUnit(out, at, placed, u, clock) : false;
			});
			observer = scene.onBeforeRenderObservable.add(() => {
				const camera = scene.activeCamera;
				if (!camera || !set) return;
				eye.copyFrom(camera.globalPosition);
				set.setEye(eye);
				if (Vector3.DistanceSquared(eye, gathered) > GATHER_SLACK * GATHER_SLACK) {
					gathered.copyFrom(eye);
					set.updateFixed(eye);
				}
			});
			console.info(`Macross City AC units: ${units.length} on the walls`);
		})
		.catch((error: unknown) => {
			console.warn('Macross City: the AC units did not load; the walls go without.', error);
		});

	const refresh = () => {
		if (set && Number.isFinite(gathered.x)) set.updateFixed(gathered, only);
	};

	return {
		root,
		ready,
		units: () => core?.units ?? [],
		wound(id, hit, since, now = since) {
			core?.wound(id, hit, since);
			// Hurt before this page saw it (#3986): what has landed since lies there, unheard.
			if (now > since) core?.landed(now);
		},
		shoot(from, shots) {
			if (!hits) return shots;
			let out: Shot[] | null = null;
			shots.forEach((shot, i) => {
				if (shot.lands === 'target') return;
				const strike = hits!.shoot(from, shot.to, clock, shot.travelMs / 1000);
				if (!strike) return;
				out ??= [...shots];
				out[i] = { to: strike.at, travelMs: shot.travelMs * strike.t, lands: 'world' };
			});
			return out ?? shots;
		},
		hit(cause, at, strength = 1, delayMs = 0) {
			hits?.blast(cause, at, strength, clock, delayMs / 1000);
		},
		takeSparks() {
			const out = sparks;
			sparks = [];
			return out;
		},
		fell(id) {
			if (!core) return;
			core.fell(id);
			refresh();
		},
		frame(now) {
			clock = now;
			if (core) {
				for (const u of core.landed(now)) {
					// Heard once each; a frame nobody listened to keeps only the latest few.
					if (landed.length >= 16) landed.shift();
					landed.push(u);
					for (let i = 0; i < DUST_RING.puffs; i++) {
						const a = (i / DUST_RING.puffs) * Math.PI * 2 + u.placement.yaw;
						puffs.last = null;
						emitPuff(
							puffs,
							{
								x: u.rest.x + Math.cos(a) * DUST_RING.radius,
								y: u.rest.y + 0.4,
								z: u.rest.z + Math.sin(a) * DUST_RING.radius
							},
							now * 1000
						);
					}
				}
				for (const h of hits?.landed(now) ?? []) {
					// Heard and sparked once each; a frame nobody looked at keeps only the latest few.
					if (sparks.length >= 16) sparks.shift();
					sparks.push(h.at);
					if (clanks.length >= 8) clanks.shift();
					clanks.push(h.at);
					const [ox, oz] = h.unit.out;
					knocks.last = null;
					emitPuff(
						knocks,
						{ x: h.at.x + ox * PUFF_OUT, y: h.at.y, z: h.at.z + oz * PUFF_OUT },
						now * 1000
					);
				}
				if (core.moving(now)) refresh();
			}
			dust.frame(now * 1000);
			knockDust.frame(now * 1000);
		},
		heard(at) {
			if (!landed.length && !clanks.length) return [];
			const out: CityHeard[] = landed.map((u) => ({
				event: 'car' as const,
				distance: Math.hypot(u.rest.x - at.x, u.rest.y - at.y, u.rest.z - at.z),
				force: 0.6
			}));
			// A round on a unit's sheet metal (#1124): the car hit's clank.
			for (const p of clanks)
				out.push({
					event: 'carHit',
					distance: Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z)
				});
			landed = [];
			clanks = [];
			return out;
		},
		reset() {
			core?.reset();
			hits?.reset();
			// A new run's clock starts at 0.
			clock = 0;
			landed = [];
			sparks = [];
			clanks = [];
			clearPuffs(puffs);
			clearPuffs(knocks);
			refresh();
		},
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			set?.dispose();
			root.dispose();
		}
	};
}
