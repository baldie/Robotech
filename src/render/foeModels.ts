// The battle pods' models (#448, core/foes/pods): an SD figure out of #436's
// `sd_macross` kit (or Miriya, the boss, out of her own `queadluun` kit, #1289), as a plain glTF model lit like the intruder's, not the
// city's instanced props. The kit's glb (50 KB) loads once per scene; each
// copy keeps its loader root (the glTF handedness turn) and only its own item.
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0/index.js';
import { kitUrl, type KitId } from '../core/city/kits';
import { foeCelMaterial, inkFoeMeshes } from './foeCel';
import { smoothFoeNormals, type FoeShade } from './foeShade';

const kits = new WeakMap<Scene, Map<KitId, Promise<AssetContainer>>>();

/** A foe kit, loaded once per scene: the pods' `sd_macross`, or Miriya's `queadluun` (#1289). */
function podKit(scene: Scene, shade: FoeShade, id: KitId): Promise<AssetContainer> {
	let byKit = kits.get(scene);
	if (!byKit) kits.set(scene, (byKit = new Map()));
	let load = byKit.get(id);
	if (!load) {
		load = LoadAssetContainerAsync(kitUrl(id), scene).then((kit) => {
			// The kit has no normals (#1256, foeShade.ts): smoothed here, before
			// any copy, unless `?foeshade=flat` leaves them to the shader's facets.
			if (shade === 'smooth') smoothFoeNormals(kit.meshes);
			// Cel bands (#1323, foeCel.ts): inked as a city kit, before the rig
			// weighs it and before any copy, so copies share it.
			if (shade === 'cel') inkFoeMeshes(kit.meshes);
			return kit;
		});
		byKit.set(id, load);
	}
	return load;
}

/**
 * A copy of one kit item, in the scene, under `parent`: its loader root
 * with the other items gone. Its soles stand at the parent's origin, its
 * front on +z. `shade` (#1256) is the first call's for the scene: the kit loads once.
 */
export async function loadPodModel(
	scene: Scene,
	item: string,
	parent: TransformNode,
	shade: FoeShade = 'smooth',
	kitId: KitId = 'sd_macross'
): Promise<AbstractMesh[]> {
	const kit = await podKit(scene, shade, kitId);
	const copy = kit.instantiateModelsToScene((name) => `${item} ${name}`, false, {
		doNotInstantiate: true
	});
	const root = copy.rootNodes[0]!;
	for (const child of root.getChildren()) {
		if (child.name !== `${item} ${item}`) child.dispose(false, true);
	}
	root.parent = parent;
	// Cel bands (#1323): the city's shader, given to the copy itself. Disposing
	// the other items above takes the kit's shared material off every mesh using it.
	if (shade === 'cel') {
		const material = foeCelMaterial(scene);
		for (const mesh of root.getChildMeshes(false)) {
			if (mesh.getTotalVertices() > 0) mesh.material = material;
		}
	}
	// The loader root is a mesh too (empty): handed back with its items, so it
	// is tagged into the world's rendering group like them.
	const meshes = root.getChildMeshes(false);
	return 'getTotalVertices' in root ? [root as AbstractMesh, ...meshes] : meshes;
}
