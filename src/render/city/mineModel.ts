// The Earth town's proximity mine (#3823): David's pick, digitalsocietyschool's "Time
// Bomb" (CREDITS.md, CC BY 4.0), sized and painted by tools/assets/blender/mine.py, which
// also gave it a loop of tape to carry it by and a dark seat for its light.
//
// In its file: metres, y = 0 the ground, 0.3 long along x, its keypad toward -z, one
// primitive on one 512 px sheet. Loaded once a scene, on Earth only.
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { MINE_MODEL, modelRoot } from '../gameAssets';
import { extractPart, type CanisterPart } from './canisterModel';

export const MINE_URL = `${modelRoot(MINE_MODEL)}mine.glb`;

/** Where the fist closes on its loop, and the top of its lamp seat, in the scene's frame (m): mine.py prints them, x mirrored. */
export const MINE_GRIP = { x: 0, y: 0.154, z: 0.0183 } as const;
export const MINE_LAMP = { x: -0.106, y: 0.124, z: 0.0183 } as const;

export interface MineFile {
	readonly body: CanisterPart;
	readonly map: BaseTexture;
}

const loads = new WeakMap<Scene, Promise<MineFile>>();

/** The mine's file, fetched once a scene, which keeps its texture. */
export function loadMine(scene: Scene): Promise<MineFile> {
	const already = loads.get(scene);
	if (already) return already;
	const load = LoadAssetContainerAsync(MINE_URL, scene, {
		pluginExtension: '.glb',
		pluginOptions: { gltf: { useSRGBBuffers: false } }
	}).then((file): MineFile => {
		const mesh = file.meshes.find((m) => m.getTotalVertices() > 0);
		const body = mesh ? extractPart(mesh) : null;
		const paint = mesh?.material as { albedoTexture?: BaseTexture | null } | null | undefined;
		const map = paint?.albedoTexture;
		if (!body || !map) throw new Error('the mine has no shape or no paint');
		// Its shape is copied into the thin-instanced mesh: only its texture stays, on the scene.
		file.textures.splice(file.textures.indexOf(map), 1);
		scene.addTexture(map);
		file.dispose();
		return { body, map };
	});
	loads.set(scene, load);
	load.catch(() => loads.delete(scene));
	return load;
}
