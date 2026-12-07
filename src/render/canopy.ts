// The fighter's canopy refracts (#164). The VF-1's glass ('Window.008') uses
// KHR_materials_transmission, and for it the glTF loader sets up a
// TransmissionHelper: a 1024 px, 4x MSAA, half-float, mipmapped render target
// that redraws every opaque mesh in the scene each frame, Earth and SDF-1
// included, for the canopy to sample. That second pass was the "scene renders
// twice" of #164: it doubled every draw for a few hundred pixels of glass.
//
// Through the canopy the player sees the cockpit and the fighter's own hull,
// so the pass keeps only those. Behind them the glass shows the clear colour,
// the near-black of space. `?canopy=scene` restores the helper's full pass.
//
// The full pass also widened the stars: sky/index.ts sets their pixel size in
// onBind, which lands one bind late, so the screen drew them with the size
// worked out for the square 1024 px target, 1.6x too wide.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';

export type CanopyLook = 'fighter' | 'scene';

export function pickCanopy(search: string): CanopyLook {
	return new URLSearchParams(search).get('canopy') === 'scene' ? 'scene' : 'fighter';
}

/** The loader's helper, kept on the scene (@babylonjs/loaders transmissionHelper). */
interface WithTransmission {
	_transmissionHelper?: { getOpaqueTarget(): Texture | null };
}

function refracts(mesh: AbstractMesh): boolean {
	const material = mesh.material;
	return material instanceof PBRMaterial && material.subSurface.isRefractionEnabled;
}

/**
 * Narrows the canopy's background pass to `meshes`, the fighter, less its
 * glass. Does nothing when no loaded model asked for transmission.
 */
export function confineRefraction(scene: Scene, meshes: readonly AbstractMesh[]): void {
	const target = (scene as Scene & WithTransmission)._transmissionHelper?.getOpaqueTarget();
	if (target instanceof RenderTargetTexture)
		target.renderList = meshes.filter((mesh) => !refracts(mesh));
}
