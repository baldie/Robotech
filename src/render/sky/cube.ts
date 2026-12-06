import { Engine } from '@babylonjs/core/Engines/engine';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Uploads six baked RGBA faces as a cube map. On its own so node tests can
 * mock it: NullEngine has no GPU cube texture (see environment.ts).
 */
export function bakeCube(scene: Scene, faces: Uint8Array[], size: number): RawCubeTexture {
	return new RawCubeTexture(
		scene,
		faces,
		size,
		Engine.TEXTUREFORMAT_RGBA,
		Engine.TEXTURETYPE_UNSIGNED_BYTE,
		false,
		false,
		Texture.BILINEAR_SAMPLINGMODE
	);
}
