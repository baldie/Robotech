// A skinned mesh is drawn on its own bones (#3019). Babylon's ShaderMaterial
// uploads a mesh's bones only when the material or its program changes, though
// it always sets the mesh's place: of two meshes drawn one after the other in
// one shared material, the second took the first's bones. A pod squatting lent
// its folded legs to the pod drawn next, which hung over the street on them at
// its full height. So a material that skins more than one skeleton hands over
// each mesh's bones as it is bound, whatever was drawn before it.
import { BindBonesParameters } from '@babylonjs/core/Materials/materialHelper.functions';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';

/** Has `material`, shared by meshes on skeletons of their own, draw each on its own bones. Returns it. */
export function bindOwnBones(material: ShaderMaterial): ShaderMaterial {
	material.onBindObservable.add((mesh) => {
		// The program is bound by now: this goes straight to it, for this draw.
		if (mesh.skeleton) BindBonesParameters(mesh, material.getEffect());
	});
	return material;
}
