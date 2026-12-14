// Drivable cars (#810), drawn: the car the pilot drives and every car moved
// this run, where core says each is (core/drive, `run.drive` and `run.cars`).
// Render only reads: the parked car's own instance is taken off the street
// through the breakables kit (as the Destroid's hatch takes its cars, #1129),
// and this draws the same kit item, painted the same (its placement keeps its
// spot, so carTint gives the same paint), as its own thin instances: one
// draw call per part of each kind of car moved, none before the first.
//
// The driven car is drawn where the pilot is drawn between steps (main.ts
// lerps the pilot, who sits in it), so it never stutters at a high refresh.
//
// A dead car (core `dead`: it came dented, or it died under the pilot) is the
// street's dented car: the same squash core/city/breakables gives a parked car
// a hit dents (`crumple`, `writeBroken`), seeded by its id. One that dies while
// watched squashes over the street's own time for it, on the run's clock.
//
// The driven car leans on its springs (#1342): core eases `roll` and `pitch`
// on the fixed step and this only turns the body by them, about its middle at
// the road, raised by half what the lean drops its low side, so the wheels stay
// on the road (a couple of centimetres of tyre either way at the most).
import type { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Placement } from '../../core/city/dressing';
import { crumple, writeBroken, type BrokenState } from '../../core/city/breakables';
import { seeded } from '../../core/breach/random';
import { itemSize, shut } from '../../core/city/kits';
import type { Drive, MovedCar } from '../../core/drive';
import type { Vec3 } from '../../core/math';
import type { BreakablesKit } from './breakablesView';
import { instanceMatrix, InstanceSet, loadKit, type KitItems } from './kitView';
import type { CityLook } from './looks';

export interface DriveView {
	/**
	 * This frame: `drive` and `cars` from the run, and the driven car's pose
	 * between steps (the pilot's, who sits in it), or null when not driving.
	 */
	frame(
		drive: Drive | null | undefined,
		cars: readonly MovedCar[] | undefined,
		pose: { position: Vec3; facing: number } | null,
		eye: Vec3,
		/** The run's clock (ms): a car that dies now squashes over the next few hundred ms of it. */
		clock?: number
	): void;
	dispose(): void;
}

export function createDriveView(
	scene: Scene,
	look: CityLook,
	/** The drivable cars' placements, in id order (core/drive drivablePlacements). */
	placements: readonly Placement[],
	breakables: BreakablesKit | null
): DriveView {
	let kit: KitItems | null = null;
	let disposed = false;
	void loadKit(scene, 'rivercars')
		.then((items) => {
			if (!disposed) kit = items;
		})
		.catch((e: unknown) => console.warn('Drivable cars: the car kit did not load', e));
	let set: InstanceSet | null = null;
	/** The ids the set was built with. */
	let built = '';
	const taken = new Set<number>();
	const poses = new Map<
		Placement,
		{
			x: number;
			y: number;
			z: number;
			heading: number;
			dent: BrokenState | null;
			roll: number;
			pitch: number;
		}
	>();
	/** Each dead car's squash, by id: from when it was first seen dead. */
	const dents = new Map<number, BrokenState>();
	/** Whether the run has been seen with each car alive, so a death is watched, not found. */
	const alive = new Set<number>();
	const eye = new Vector3();
	let now = 0;
	const dentOf = (c: MovedCar): BrokenState | null => {
		if (!c.dead) {
			alive.add(c.id);
			return null;
		}
		let d = dents.get(c.id);
		if (!d) {
			// Watched dying: squash from now. Found dead (it came dented): squashed already.
			const start = alive.has(c.id) ? now : -1e9;
			d = {
				kind: 'car',
				at: start,
				dirX: 0,
				dirZ: 0,
				angle: 0,
				burning: false,
				...crumple(seeded(810_000 + c.id))
			};
			dents.set(c.id, d);
		}
		return d;
	};
	return {
		frame(drive, cars, pose, at, clock = 0) {
			now = clock;
			const ids = new Set<number>((cars ?? []).map((c) => c.id));
			if (drive) ids.add(drive.id);
			// A new run: every car back where it was parked (the breakables kit puts them back).
			if (!ids.size && taken.size) {
				taken.clear();
				dents.clear();
				alive.clear();
			}
			for (const id of ids)
				if (!taken.has(id)) {
					taken.add(id);
					const p = placements[id];
					if (p) breakables?.clear((all) => (all.includes(p) ? [p] : []));
				}
			poses.clear();
			for (const c of cars ?? []) {
				if (drive?.id === c.id) continue;
				const p = placements[c.id];
				if (p)
					poses.set(p, {
						x: c.x,
						y: c.y,
						z: c.z,
						heading: c.heading,
						dent: dentOf(c),
						roll: 0,
						pitch: 0
					});
			}
			if (drive) {
				const p = placements[drive.id];
				const pos = pose?.position ?? drive;
				if (p)
					poses.set(p, {
						x: pos.x,
						y: pos.y,
						z: pos.z,
						heading: pose?.facing ?? drive.heading,
						dent: dentOf(drive),
						roll: drive.roll,
						pitch: drive.pitch
					});
			}
			if (!kit) return;
			const key = [...ids].sort((a, b) => a - b).join(',');
			if (key !== built) {
				set?.dispose();
				set = null;
				built = key;
				const drawn = [...ids].flatMap((id) => (placements[id] ? [placements[id]] : []));
				if (drawn.length) {
					set = new InstanceSet(scene, kit, drawn, {
						name: 'Driven cars',
						look,
						parent: null,
						shaded: true,
						reach: () => 1e6,
						// The street's props draw the same items: this set's own buffers.
						ownGeometry: true
					});
					set.setPoser((p, out, i) => {
						const q = poses.get(p);
						if (!q) return false;
						// Dead: the street's dented car, where this one stands.
						if (
							q.dent &&
							writeBroken(
								out,
								i,
								{ ...p, x: q.x, y: q.y + (p.rise ?? 0), z: q.z, yaw: q.heading },
								q.dent,
								now
							)
						)
							return true;
						if (!q.roll && !q.pitch) {
							instanceMatrix(out, i, q.x, q.y + (p.rise ?? 0), q.z, q.heading, p.scale, p.stretch);
							return true;
						}
						// Leaning (#1342): its low side's drop halved, so neither side's wheels leave the road.
						const [w, , d] = itemSize(shut(p.item));
						const lift =
							((w * p.scale * Math.abs(Math.sin(q.roll))) / 2 +
								(d * p.scale * Math.abs(Math.sin(q.pitch))) / 2) /
							2;
						instanceMatrix(
							out,
							i,
							q.x,
							q.y + (p.rise ?? 0) + lift,
							q.z,
							q.heading,
							p.scale,
							p.stretch,
							q.pitch,
							1,
							q.roll
						);
						return true;
					});
				}
			}
			if (!set) return;
			eye.set(at.x, at.y, at.z);
			set.setEye(eye);
			set.updateFixed(eye);
		},
		dispose() {
			disposed = true;
			set?.dispose();
			set = null;
		}
	};
}
