// One leaf of a door's face (#529, after #420's roll-up shutter), made in code
// at load like the asphalt (#331), so it costs no download: one small RGBA
// rectangle, read once across a leaf. The other leaf is the same, mirrored.
//
// A spaceship door, after David's reference (materials guess, not yet seen by
// him): a white moulded leaf, a long tapered raised panel up its seam side and
// two stacked rounded panels low on its outer side, thin cyan-white light
// strips tracing the panels and running up the outer edge, and a small slatted
// light vent at the top. The upper part of the tall panel is frosted glass,
// the only part not opaque, so a lobby across the street (#410) still reads
// through a shut door.
//
// u runs from the leaf's outer edge (0, the jamb it slides into) to its seam
// edge (1); rows run from its foot (row 0) to its head, as the leaf's v.

/** Texels across a leaf and up it: powers of two, so it mipmaps on WebGL1 too. */
export const SHUTTER_TEXELS = { width: 128, height: 256 } as const;

/** A leaf's size in metres, for round corners and even strips: half a street door (STREET_DOOR). */
const LEAF = { w: 1.2, h: 2.7 } as const;

interface Box {
	readonly u0: number;
	readonly u1: number;
	readonly v0: number;
	readonly v1: number;
}

/** Where things are on the leaf, as shares of its width (u) and height (v). */
export const SHUTTER_FACE = {
	/** The light strip up the outer edge. */
	edge: { u0: 0.03, u1: 0.058 },
	/** The seam's shadow line along the seam edge: past this. */
	seam: 0.985,
	/** The tall panel up the seam side: its seam edge, and its outer edge at foot and head (it tapers). */
	tall: { u1: 0.9, uFoot: 0.66, uHead: 0.46, v0: 0.06, v1: 0.86 },
	/** The two stacked panels low on the outer side. */
	low: [
		{ u0: 0.14, u1: 0.54, v0: 0.06, v1: 0.2 },
		{ u0: 0.14, u1: 0.54, v0: 0.23, v1: 0.37 }
	] as readonly Box[],
	/** The frosted glass in the tall panel's upper part. */
	glass: { v0: 0.55, v1: 0.8 },
	/** The light vent at the top: this many slats. */
	vent: { u0: 0.22, u1: 0.78, v0: 0.905, v1: 0.955, slats: 4 },
	/** The frosted glass: how opaque. */
	glassAlpha: 0.5,
	/** Corner radius of the panels, the light strip's width and the bevel's, in metres. */
	radius: 0.05,
	strip: 0.018,
	bevel: 0.022
} as const;

type RGB = readonly [number, number, number];
// Unlit, so these are the displayed colours: the whole moulding stays under
// bloom's threshold (bloom/looks.ts, 0.92 displayed luma), or a shut door
// glows like a lamp (#1248: "doors too bright"). Only the light strips come
// near it, and they stay under too. A guess (Taste.md, colour-lighting).
const SHELL: RGB = [0.8, 0.82, 0.85];
const RAISED: RGB = [0.85, 0.86, 0.875];
const BEVEL_LIT: RGB = [0.87, 0.875, 0.885];
const BEVEL_DARK: RGB = [0.66, 0.69, 0.73];
/** The light strips, as bright as unlit gets: cyan-white. */
export const DOOR_LIGHT: RGB = [0.6, 0.94, 1];
const SEAM_LINE: RGB = [0.32, 0.35, 0.4];
const VENT: RGB = [0.42, 0.46, 0.52];
const GLASS: RGB = [0.7, 0.86, 0.92];

/** Signed distance (m) from a point (m) to a box (shares) rounded by r (m); negative inside. */
function roundBox(
	x: number,
	y: number,
	u0: number,
	u1: number,
	v0: number,
	v1: number,
	r: number
): number {
	const hx = ((u1 - u0) / 2) * LEAF.w - r,
		hy = ((v1 - v0) / 2) * LEAF.h - r;
	const qx = Math.abs(x - ((u0 + u1) / 2) * LEAF.w) - hx,
		qy = Math.abs(y - ((v0 + v1) / 2) * LEAF.h) - hy;
	const ox = qx > 0 ? qx : 0,
		oy = qy > 0 ? qy : 0;
	return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Signed distance (m) to panel i: 0 the tall tapered one, a rounded box whose
 * outer edge slants with height (measured across, not square to the slant: at
 * this taper, about 6 degrees, the two differ by under one per cent), then the
 * low ones.
 */
function panel(i: number, x: number, y: number): number {
	const f = SHUTTER_FACE;
	if (i > 0) {
		const b = f.low[i - 1]!;
		return roundBox(x, y, b.u0, b.u1, b.v0, b.v1, f.radius);
	}
	const t = f.tall;
	const k = Math.min(1, Math.max(0, (y / LEAF.h - t.v0) / (t.v1 - t.v0)));
	return roundBox(x, y, t.uFoot + (t.uHead - t.uFoot) * k, t.u1, t.v0, t.v1, f.radius);
}

/** A colour and its alpha. */
type Shade = readonly [RGB, number];
const shell: Shade = [SHELL, 1],
	raised: Shade = [RAISED, 1],
	bevelLit: Shade = [BEVEL_LIT, 1],
	bevelDark: Shade = [BEVEL_DARK, 1],
	light: Shade = [DOOR_LIGHT, 1],
	seam: Shade = [SEAM_LINE, 1],
	vented: Shade = [VENT, 1],
	glassy: Shade = [GLASS, SHUTTER_FACE.glassAlpha];

/** What one point of the leaf shows: colour and alpha. */
function shade(u: number, v: number): Shade {
	const f = SHUTTER_FACE;
	const x = u * LEAF.w,
		y = v * LEAF.h;
	if (u > f.seam) return seam;
	if (u > f.edge.u0 && u < f.edge.u1 && v > 0.015 && v < 0.985) return light;
	const vent = f.vent;
	if (u > vent.u0 && u < vent.u1 && v > vent.v0 && v < vent.v1) {
		const s = ((v - vent.v0) / (vent.v1 - vent.v0)) * vent.slats;
		return s % 1 < 0.45 ? light : vented;
	}
	for (let i = 0; i <= f.low.length; i++) {
		const d = panel(i, x, y);
		if (d > f.strip) continue;
		if (d > 0) return light;
		if (i === 0 && v > f.glass.v0 && v < f.glass.v1 && d < -f.bevel - 0.02) return glassy;
		if (d > -f.bevel) {
			// The moulding's bevel: the faces toward the head and the seam lit, the others in shade.
			const e = 0.003;
			const up = d - panel(i, x, y - e),
				seamward = d - panel(i, x - e, y);
			return up + seamward * 0.5 > 0 ? bevelLit : bevelDark;
		}
		return raised;
	}
	return shell;
}

/** Samples per texel, each way: the strips and round corners come out smooth. */
const SS = 2;

let made: Uint8Array | null = null;

/** A leaf's texels, RGBA bytes, row 0 its foot: made once, shared by every door's view. */
export function shutterTexels(): Uint8Array {
	return (made ??= makeTexels());
}

function makeTexels(): Uint8Array {
	const { width: w, height: h } = SHUTTER_TEXELS;
	const out = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			let r = 0,
				g = 0,
				b = 0,
				a = 0;
			for (let j = 0; j < SS; j++)
				for (let i = 0; i < SS; i++) {
					const [c, al] = shade((x + (i + 0.5) / SS) / w, (y + (j + 0.5) / SS) / h);
					r += c[0];
					g += c[1];
					b += c[2];
					a += al;
				}
			const n = SS * SS;
			const o = (y * w + x) * 4;
			out[o] = Math.round((r / n) * 255);
			out[o + 1] = Math.round((g / n) * 255);
			out[o + 2] = Math.round((b / n) * 255);
			out[o + 3] = Math.round((a / n) * 255);
		}
	return out;
}
