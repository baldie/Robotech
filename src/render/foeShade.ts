// How the foes are shaded: every intruder kind (pods, officer, boss) in the
// city's inked, banded cel shader (render/foeCel.ts). David's verdict on card
// #1297 (option C; #1419, #1485): "all intruders stay cell shaded like the city".
// The smooth and flat-facet options are gone.
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { foeCelMaterial, inkFoeMeshes, isFoeCel } from './foeCel';

/** The colour map a foe's glTF material draws with, if any (the Queadluun-Rau's paint). */
export function mapOf(mesh: AbstractMesh): BaseTexture | null {
	const material = mesh.material as {
		albedoTexture?: BaseTexture | null;
		diffuseTexture?: BaseTexture | null;
	} | null;
	return material?.albedoTexture ?? material?.diffuseTexture ?? null;
}

/**
 * Every foe mesh in cel bands, whatever its kind: the one call on each model's
 * load (before its leg rig and shader compile) and on each copy (render/mission
 * foeMeshes). Inks each geometry as a city kit and dresses each mesh in the
 * city's banded shader, keeping the mesh's own colour map. Instances share their
 * source's geometry and material, so they are left to it.
 */
export function shadeFoes(scene: Scene, meshes: readonly AbstractMesh[]): void {
	for (const mesh of inkFoeMeshes(meshes)) {
		if (mesh.getClassName() === 'InstancedMesh' || mesh.getTotalVertices() === 0) continue;
		if (isFoeCel(mesh.material)) continue;
		mesh.material = foeCelMaterial(scene, mapOf(mesh));
	}
}
