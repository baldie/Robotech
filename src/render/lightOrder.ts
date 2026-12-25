/**
 * A light that joins meshes already drawn (#3027). Babylon finds a compiled shader
 * by its text, and lists a mesh's defines in the order that mesh first met them: one
 * drawn under three lights writes a fourth's at the end, one made after the fourth
 * writes them in line. The same shader, linked twice. So the craft's merged copies,
 * made at the first change of form, linked every one of theirs in the air: two
 * freezes of 0.8 s in a browser that waits for each link.
 */
import type { Light } from '@babylonjs/core/Lights/light';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

/** Whether a mesh has compiled a shader that counts lights: a sprite's or the city's own does not. */
const countsLights = (mesh: AbstractMesh) =>
	!!mesh.subMeshes?.some((sub) => !!sub.materialDefines && 'LIGHTCOUNT' in sub.materialDefines);

/**
 * Has the meshes only this light names list their defines afresh. Call it as the light
 * comes on: their shaders are due to be compiled for it anyway, so it costs none more.
 * The rest are left alone: a shader goes with the last mesh to let go of it.
 */
export function relist(light: Light): void {
	for (const mesh of light.includedOnlyMeshes) if (countsLights(mesh)) mesh.resetDrawCache();
}
