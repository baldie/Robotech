// The cloud map as one byte a pixel (#175 review). A WebP decodes to RGBA, and
// uploaded as it is the cloud map took four bytes a pixel for one channel of
// data: 57 of the 69 MiB at 8K. On WebGL2 index.ts uploads only the red channel
// as an R8 texture instead; this is the engine-free half, kept here to test.

/**
 * The red channel of decoded RGBA pixels, rows turned over: an image's top row
 * is its first, and Babylon's textures put the top at v = 1 (invertY), which a
 * raw upload does not do by itself.
 */
export function redRows(rgba: ArrayLike<number>, width: number, height: number): Uint8Array {
	const out = new Uint8Array(width * height);
	for (let y = 0; y < height; y++) {
		const from = y * width * 4,
			to = (height - 1 - y) * width;
		for (let x = 0; x < width; x++) out[to + x] = rgba[from + x * 4]!;
	}
	return out;
}
