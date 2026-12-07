import { Engine } from '@babylonjs/core/Engines/engine';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Uploads six baked sRGB RGBA faces, in WebGL face order, as a cube map. On
 * its own so node tests can mock it: NullEngine has no GPU cube texture.
 *
 * `mipmapped` is for PBR reflection and ambient light: a trilinear mip chain,
 * not prefiltered, since at a few texels a face Babylon's mips are blur
 * enough. Without it, a bilinear cube for drawing the sky itself.
 */
export function bakeCube(
	scene: Scene,
	faces: Uint8Array[],
	size: number,
	mipmapped = false
): RawCubeTexture {
	const texture = new RawCubeTexture(
		scene,
		faces,
		size,
		Engine.TEXTUREFORMAT_RGBA,
		Engine.TEXTURETYPE_UNSIGNED_BYTE,
		mipmapped,
		false,
		mipmapped ? Texture.TRILINEAR_SAMPLINGMODE : Texture.BILINEAR_SAMPLINGMODE
	);
	if (mipmapped) texture.gammaSpace = true;
	return texture;
}
