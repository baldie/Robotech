// Lunk's truck (#3151): RGriffin65's ATT-30 (CREDITS.md, CC-BY-SA-4.0), slimmed,
// painted and its bed loaded by tools/assets/blender/lunk_truck.py. Two meshes on
// one paint, the truck and its tailgate, which turns on its own hinge at the
// bed's floor. In the file as in core: y = 0 the ground, the tail +z.
//
// When the tailgate drops is core's (core/earth/truckStep): it is told here how far.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { celCraft } from '../craftCel';
import { LUNK_TRUCK_MODEL, modelRoot } from '../gameAssets';
import { tagWorld } from '../groups';
import { castShadow } from '../shadowPolicy';
import { cityHaze } from './hazePlugin';

export const TRUCK_URL = `${modelRoot(LUNK_TRUCK_MODEL)}truck.glb`;

/** How far round the tailgate comes (radians): its outside lies level, a finger over the exhausts. */
export const GATE_DROP = (46 * Math.PI) / 180;

/** The file; `url` is a test's. */
export const loadTruck = (scene: Scene, url = TRUCK_URL): Promise<AssetContainer> =>
	LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });

export interface TruckModel {
	readonly root: TransformNode;
	readonly meshes: readonly AbstractMesh[];
	/** How far down its tailgate is: 0 shut .. 1 down. */
	drop(k: number): void;
	dispose(): void;
}

/** One truck from the file. They share its paint and geometry. */
export function createTruckModel(scene: Scene, from: AssetContainer, name: string): TruckModel {
	const root = new TransformNode(name, scene);
	const made = from.instantiateModelsToScene((n) => n, false, { doNotInstantiate: true });
	for (const node of made.rootNodes) node.parent = root;
	const meshes = root.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);
	const gate = root.getDescendants(false).find((n) => n.name === 'Tailgate');
	if (!(gate instanceof TransformNode)) throw new Error("Lunk's truck has no tailgate");
	gate.rotationQuaternion = null;
	for (const mesh of meshes) {
		mesh.isPickable = false;
		if (mesh.material) cityHaze(mesh.material);
	}
	tagWorld(meshes);
	celCraft(meshes);
	castShadow(scene, meshes);
	return {
		root,
		meshes,
		drop: (k) => void (gate.rotation.x = GATE_DROP * k),
		dispose() {
			made.dispose();
			root.dispose();
		}
	};
}
