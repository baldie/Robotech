import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Engine } from '@babylonjs/core/Engines/engine';
import type { Scene } from '@babylonjs/core/scene';

/** The grey gradient that lit the game before #77; `?light=off` keeps it. */
export function neutralEnvironment(scene: Scene): RawCubeTexture {
	const size = 8;
	// Face order is +X, -X, +Y, -Y, +Z, -Z.
	const faces = [0, 1, 2, 3, 4, 5].map((face) => {
		const pixels = new Uint8Array(size * size * 4);
		for (let y = 0; y < size; y++) {
			// Up on the top face, down on the bottom, a gradient on the sides.
			const up = face === 2 ? 1 : face === 3 ? 0 : 1 - y / (size - 1);
			const level = 38 + up * 180;
			for (let x = 0; x < size; x++) {
				const i = (y * size + x) * 4;
				pixels[i] = level * 0.94;
				pixels[i + 1] = level * 0.97;
				pixels[i + 2] = level;
				pixels[i + 3] = 255;
			}
		}
		return pixels;
	});
	return environmentCube(scene, faces, size);
}

/**
 * Six sRGB RGBA faces as a mipmapped cube for PBR reflection and ambient light.
 * Not prefiltered: at a few texels a face, Babylon's mip chain is blur enough.
 */
export function environmentCube(scene: Scene, faces: Uint8Array[], size: number): RawCubeTexture {
	const texture = new RawCubeTexture(
		scene,
		faces,
		size,
		Engine.TEXTUREFORMAT_RGBA,
		Engine.TEXTURETYPE_UNSIGNED_BYTE,
		true,
		false,
		Texture.TRILINEAR_SAMPLINGMODE
	);
	texture.gammaSpace = true;
	return texture;
}
