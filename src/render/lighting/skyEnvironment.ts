// The environment map for the lighting candidates: the painted space backdrop
// itself, so the hull reflects and is filled by the sky the player sees rather
// than a grey studio gradient. Kept free of Babylon so it can be tested in node.
import { backdropShader, faceDirection, SPACE, type Backdrop } from '../sky/backdrop';

/**
 * Six sRGB RGBA faces, `size` texels square, in WebGL face order. `gain`
 * brightens the backdrop (which is painted near black) so it can light
 * anything at all; 'none' is the flat clear colour.
 */
export function paintSkyEnvironment(
	backdrop: Backdrop | 'none',
	size: number,
	gain: number
): Uint8Array[] {
	const shade = backdrop === 'none' ? () => SPACE : backdropShader(backdrop);
	return [0, 1, 2, 3, 4, 5].map((face) => {
		const pixels = new Uint8Array(size * size * 4);
		for (let y = 0; y < size; y++) {
			for (let x = 0; x < size; x++) {
				const c = shade(faceDirection(face, x, y, size));
				const i = (y * size + x) * 4;
				for (let k = 0; k < 3; k++) {
					pixels[i + k] = Math.round(Math.min(1, Math.max(0, c[k]! * gain)) * 255);
				}
				pixels[i + 3] = 255;
			}
		}
		return pixels;
	});
}
