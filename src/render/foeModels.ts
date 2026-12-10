// The battle pods' models (#448, core/foes/pods): an SD figure out of #436's
// `sd_macross` kit, as a plain glTF model lit like the intruder's, not the
// city's instanced props. The kit's glb (50 KB) loads once per scene; each
// copy keeps its loader root (the glTF handedness turn) and only its own item.
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0/index.js';
import { kitUrl } from '../core/city/kits';

const kits = new WeakMap<Scene, Promise<AssetContainer>>();

function podKit(scene: Scene): Promise<AssetContainer> {
	let load = kits.get(scene);
	if (!load) {
		load = LoadAssetContainerAsync(kitUrl('sd_macross'), scene);
		kits.set(scene, load);
	}
	return load;
}

/**
 * A copy of one kit item, in the scene, under `parent`: its loader root
 * with the other items gone. Its soles stand at the parent's origin, its
 * front on +z.
 */
export async function loadPodModel(
	scene: Scene,
	item: string,
	parent: TransformNode
): Promise<AbstractMesh[]> {
	const kit = await podKit(scene);
	const copy = kit.instantiateModelsToScene((name) => `${item} ${name}`, false, {
		doNotInstantiate: true
	});
	const root = copy.rootNodes[0]!;
	for (const child of root.getChildren()) {
		if (child.name !== `${item} ${item}`) child.dispose(false, true);
	}
	root.parent = parent;
	// The loader root is a mesh too (empty): handed back with its items, so it
	// is tagged into the world's rendering group like them.
	const meshes = root.getChildMeshes(false);
	return 'getTotalVertices' in root ? [root as AbstractMesh, ...meshes] : meshes;
}
