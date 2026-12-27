import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Offers Babylon only the meshes that are switched on when it picks what to draw (#3365).
 *
 * By default it walks every mesh each frame and looks up its LOD before asking whether it
 * is on, and a city holds about 1,000 meshes with 700 off. A mesh that is off is dropped
 * there either way, so the picture is the same. The list is made afresh on each call: a
 * mesh switched on just before the draw is in it.
 */
export function offerEnabledMeshes(scene: Scene): void {
	const list = { data: [] as AbstractMesh[], length: 0 };
	scene.getActiveMeshCandidates = () => {
		const { meshes } = scene;
		let n = 0;
		for (let i = 0; i < meshes.length; i++) {
			const mesh = meshes[i]!;
			if (mesh.isEnabled()) list.data[n++] = mesh;
		}
		// Cut to size, so a mesh that has gone is not held here.
		list.data.length = list.length = n;
		return list;
	};
}
