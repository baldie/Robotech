// The shutter's face (#420), made in code at load like the asphalt (#331), so
// it costs no download: one small RGBA square, read once across a doorway.
//
// A sci-fi roll-up shutter (materials guess, not yet seen by David): pale
// blue-grey ribbed slats between dark side rails, a black-and-yellow hazard
// band along its foot over a rubber seal, a narrow tinted vision slot at eye
// height (the only part not opaque, so a lobby across the street (#410) still
// shows through a shut door), and a cyan status strip above it.
//
// Rows run from the panel's foot (row 0) to its head, as the shutter's v.

/** Texels across the doorway and up it: powers of two, so it mipmaps on WebGL1 too. */
export const SHUTTER_TEXELS = { width: 64, height: 128 } as const;

/** Where things are on the panel, as shares of its width (u) and height (v). */
export const SHUTTER_FACE = {
	rail: 0.06,
	seal: 0.02,
	hazard: 0.075,
	/** Slats: this many up the panel. */
	slats: 14,
	slot: { u0: 0.16, u1: 0.84, v0: 0.6, v1: 0.67 },
	light: { u0: 0.38, u1: 0.62, v0: 0.76, v1: 0.775 },
	/** The vision slot's glass: how opaque. */
	glassAlpha: 0.45
} as const;

type RGB = readonly [number, number, number];
const SLAT: RGB = [0.58, 0.62, 0.67];
const SEAM: RGB = [0.3, 0.33, 0.37];
const RIDGE: RGB = [0.72, 0.75, 0.79];
const RAIL: RGB = [0.34, 0.37, 0.41];
const SEAL: RGB = [0.08, 0.08, 0.09];
const HAZARD_A: RGB = [0.95, 0.74, 0.12];
const HAZARD_B: RGB = [0.12, 0.12, 0.13];
const GLASS: RGB = [0.32, 0.55, 0.64];
const FRAME: RGB = [0.18, 0.2, 0.23];
const LIGHT: RGB = [0.45, 0.95, 1];

/** The shutter's texels, RGBA bytes, row 0 its foot. */
export function shutterTexels(): Uint8Array {
	const { width: w, height: h } = SHUTTER_TEXELS;
	const f = SHUTTER_FACE;
	const out = new Uint8Array(w * h * 4);
	const slatRows = h / f.slats;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const u = (x + 0.5) / w,
				v = (y + 0.5) / h;
			let c: RGB;
			let a = 1;
			const inSlot = u > f.slot.u0 && u < f.slot.u1 && v > f.slot.v0 && v < f.slot.v1;
			const slotFrame =
				u > f.slot.u0 - 1.5 / w &&
				u < f.slot.u1 + 1.5 / w &&
				v > f.slot.v0 - 1.5 / h &&
				v < f.slot.v1 + 1.5 / h;
			if (v < f.seal) c = SEAL;
			else if (v < f.hazard) c = Math.floor((x + y) / 6) % 2 ? HAZARD_B : HAZARD_A;
			else if (u < f.rail || u > 1 - f.rail) c = RAIL;
			else if (inSlot) {
				c = GLASS;
				a = f.glassAlpha;
			} else if (slotFrame) c = FRAME;
			else if (u > f.light.u0 && u < f.light.u1 && v > f.light.v0 && v < f.light.v1) c = LIGHT;
			else {
				// A ribbed slat: a dark seam at its foot, a pale ridge just over it.
				const r = y % slatRows;
				c = r < 1 ? SEAM : r < 2 ? RIDGE : SLAT;
			}
			const i = (y * w + x) * 4;
			out[i] = Math.round(c[0] * 255);
			out[i + 1] = Math.round(c[1] * 255);
			out[i + 2] = Math.round(c[2] * 255);
			out[i + 3] = Math.round(a * 255);
		}
	return out;
}
