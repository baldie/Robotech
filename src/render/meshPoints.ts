// A skinned mesh keeps no list of its points (#3976). Babylon stores one Vector3 per vertex on
// each copy, for picking; nothing here picks, and Earth's Invid alone held about 36 MB of them.
import { Mesh } from '@babylonjs/core/Meshes/mesh';

const refresh = Mesh.prototype.refreshBoundingInfo;

/** Every mesh's bounds are worked out as before, and its points are not kept. Safe to call again. */
export function keepNoPoints(): void {
	Mesh.prototype.refreshBoundingInfo = function (options = false, applyMorph = false) {
		const asked = typeof options === 'object' ? options : { applySkeleton: options, applyMorph };
		return refresh.call(this, { updatePositionsArray: false, ...asked });
	};
}
