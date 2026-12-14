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
import type { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Placement } from '../../core/city/dressing';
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
		eye: Vec3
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
	const poses = new Map<Placement, { x: number; y: number; z: number; heading: number }>();
	const eye = new Vector3();
	return {
		frame(drive, cars, pose, at) {
			const ids = new Set<number>((cars ?? []).map((c) => c.id));
			if (drive) ids.add(drive.id);
			// A new run: every car back where it was parked (the breakables kit puts them back).
			if (!ids.size && taken.size) taken.clear();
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
				if (p) poses.set(p, { x: c.x, y: c.y, z: c.z, heading: c.heading });
			}
			if (drive) {
				const p = placements[drive.id];
				const pos = pose?.position ?? drive;
				if (p)
					poses.set(p, { x: pos.x, y: pos.y, z: pos.z, heading: pose?.facing ?? drive.heading });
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
						instanceMatrix(out, i, q.x, q.y + (p.rise ?? 0), q.z, q.heading, p.scale, p.stretch);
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
