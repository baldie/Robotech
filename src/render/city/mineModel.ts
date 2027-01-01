// The Earth town's proximity mine (#4482): David's pick, Oim's bomb from MOSPEADA
// (CREDITS.md, CC BY-SA 4.0), slimmed and painted by tools/assets/blender/mine.py, which
// also took the countdown off its display and made that a pane of dark glass.
//
// In its file: metres, y = 0 the ground, 0.3 long along x, its display up and read from
// -z, one primitive on one 512 px sheet. Loaded once a scene, on Earth only.
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { MINE_MODEL, modelRoot } from '../gameAssets';
import { extractPart, type CanisterPart } from './canisterModel';

export const MINE_URL = `${modelRoot(MINE_MODEL)}mine.glb`;

/** Where the fist closes, over the frame of its display at the mine's middle, in the scene's frame (m). */
export const MINE_GRIP = { x: 0, y: 0.097, z: 0 } as const;
/** The middle of its display's glass, which lights once it is armed: mine.py prints it, x mirrored. */
export const MINE_LAMP = { x: 0.0264, y: 0.1055, z: 0.0008 } as const;
/** The glass: along and across (m). */
export const MINE_GLASS = { long: 0.1458, wide: 0.0264 } as const;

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
