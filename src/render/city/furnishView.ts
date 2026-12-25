// A building's furniture on screen (#318): core/city/furnish's placements,
// instanced from the kits once they are in (kitView.ts). Made with the
// interior and disposed with it.
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import type { Placement } from '../../core/city/dressing';
import type { KitId } from '../../core/city/kits';
import { InstanceSet, loadKit } from './kitView';
import type { DayMap } from './daylightView';
import type { CityLook } from './looks';

/** Indoors everything in the building is drawn: it is one building, and walls hide the rest. */
const INDOOR_REACH = 400;

export function furnishView(
	scene: Scene,
	placements: readonly Placement[],
	look: CityLook,
	day: DayMap | null = null
): { readonly ready: Promise<void>; dispose(): void } {
	let set: InstanceSet | null = null;
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	let disposed = false;
	const kits = [...new Set(placements.map((p) => p.item.split('/')[0] as KitId))];
	const ready = Promise.all(kits.map((id) => loadKit(scene, id)))
		.then((loaded) => {
			if (disposed) return;
			set = new InstanceSet(scene, new Map(loaded.flatMap((k) => [...k])), placements, {
				name: 'Interior furniture',
				// Indoors, where the sun never reaches (#1650).
				shadow: 'interior-only',
				look,
				parent: null,
				reach: () => INDOOR_REACH,
				day
			});
			const eye = new Vector3();
			let gathered = false;
			observer = scene.onBeforeRenderObservable.add(() => {
				const camera = scene.activeCamera;
				if (!camera || !set) return;
				eye.copyFrom(camera.globalPosition);
				set.setEye(eye);
				if (!gathered) set.updateFixed(eye);
				gathered = true;
			});
		})
		.catch((error: unknown) => console.warn('Interior furniture did not load.', error));
	return {
		ready,
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			set?.dispose();
		}
	};
}
