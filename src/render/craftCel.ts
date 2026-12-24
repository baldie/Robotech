/** Every Veritech in the same cel bands (#2839): stubs, the tests first. */
import type { Material } from '@babylonjs/core/Materials/material';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';

export interface CraftLight {
	readonly key: Vector3;
	readonly ambient: Vector3;
}

export function pickCraftCel(search: string): boolean {
	void search;
	return true;
}

export function setCraftCel(scene: Scene, on: boolean): void {
	void [scene, on];
}

export function celCraft(meshes: readonly AbstractMesh[]): void {
	void meshes;
}

export function isCraftCel(material: Material | null | undefined): boolean {
	void material;
	return false;
}

export function craftLight(scene: Scene): CraftLight | null {
	void scene;
	return null;
}
