// A lift's car between floors (#634). Stopped, the shaft is the car: the
// floor's own slab under it and its ceiling over it, the shaft's walls round
// it (render/city/interior). Riding, the car leaves those behind and passes
// through every floor's slab on its way, so while it moves it is drawn on its
// own, in the city's cel shader like the inside it stands in, in CAR_GROUP:
// after the world, its depth cleared, so the slabs it passes never show in it.
// Built once per lift and floor it leaves (a few dozen triangles), moved up
// and down the shaft.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import type { Lift } from '../../core/city/lifts';
import { CAR_GROUP } from '../groups';
import { cityMaterial, toMesh } from './index';
import { liftCarGeometry } from './interior';
import type { CityLook } from './looks';

export interface LiftCarView {
	/**
	 * The car of `lift` with its floor at `y`, built as it was on stop `from`
	 * (its height, its floor's colour `plan`), or put away (null).
	 */
	frame(car: { lift: Lift; from: number; y: number; plan: string } | null): void;
	/** Is it drawn now: for a headless check. */
	readonly shown: boolean;
	/** Triangles while drawn. */
	readonly triangles: number;
	dispose(): void;
}

export function createLiftCarView(scene: Scene, look: CityLook): LiftCarView {
	const material = cityMaterial(scene, 'Lift car', look);
	const eye = new Vector3();
	const follow = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (!camera) return;
		eye.copyFrom(camera.globalPosition);
		material.setVector3('eye', eye);
	});
	let mesh: Mesh | null = null;
	let key = '';
	let triangles = 0;
	return {
		get shown() {
			return !!mesh?.isEnabled();
		},
		get triangles() {
			return triangles;
		},
		frame(car) {
			if (!car) {
				mesh?.setEnabled(false);
				return;
			}
			const stop = car.lift.stops[car.from]!;
			const height = stop.ceiling - stop.y;
			const want = `${car.lift.id}|${height.toFixed(3)}|${car.plan}`;
			if (!mesh || want !== key) {
				mesh?.dispose();
				mesh = toMesh(liftCarGeometry(car.lift, height, car.plan), 'Lift car', scene);
				mesh.material = material;
				mesh.renderingGroupId = CAR_GROUP;
				mesh.unfreezeWorldMatrix();
				mesh.alwaysSelectAsActiveMesh = true;
				triangles = mesh.getTotalIndices() / 3;
				key = want;
			}
			mesh.position.y = car.y;
			mesh.setEnabled(true);
		},
		dispose() {
			scene.onBeforeRenderObservable.remove(follow);
			mesh?.dispose();
			mesh = null;
			material.dispose();
		}
	};
}
