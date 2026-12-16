// The U.N. Spacy hangar's floor (#1647, after #1258's flat grey): one texture
// laid once across the whole hall, made in code when the hall is first drawn,
// like the shutters' leaf (render/city/shutterTexture) and the hull's plating
// (#636, #907), so it costs no download and never repeats.
//
// David, from play: "the floor of the bunker needs a texture". A guess
// (materials), not yet seen by him, behind Options > Experimental > Bunker
// floor (`?bunkerfloor=`):
//
// - `marked`: poured concrete in 6 m slabs, each a shade apart, saw cuts
//   between them and a wider sealed joint every 24 m along the hall; painted
//   in yellow, a bay round each Destroid and each Veritech's rig, a walkway
//   along the hall in front of the Destroids and up to it from the lift; a
//   stencilled bay number (01 to 03 the Destroids, 04 and 05 the rigs); faint
//   tyre marks from the lift to each rig and along the aisle; oil stains under
//   the Destroids and the rigs; the paint scuffed;
// - `slabs`: the plainer one, the slabs, their tones and joints only.
//
// Surfaces stay what they are in life (Taste.md, #636): the texture's detail is
// never inked; the hall's own edges keep the material's ink.
//
// Its frame is the hall's (core/city/spacyHangar): u along its front (the
// hangar's `s`, as render/city/spacyHangarView frameOf), v in from its street
// side wall (-out). Row 0 is v = 0, column 0 is u = 0, so a texel's middle is
// at ((i + 0.5) / width * length, (j + 0.5) / height * depth).
import { SPACY, type SpacyHangar } from '../../core/city/spacyHangar';

export type BunkerFloor = 'flat' | 'marked' | 'slabs';

/**
 * `?bunkerfloor=marked|slabs` (Options > Experimental > Bunker floor, #1647): a `view`
 * choice. The hall's floor as today's flat grey (no word), or one of the two textures.
 */
export function pickBunkerFloor(search: string): BunkerFloor {
	const word = new URLSearchParams(search).get('bunkerfloor')?.trim().toLowerCase();
	return word === 'marked' || word === 'slabs' ? word : 'flat';
}

/** Texels across the hall (along its front) and in: powers of two, so it mipmaps on WebGL1. Halved on low power. */
export const FLOOR_TEXELS = { width: 2048, height: 1024 } as const;

type RGB = readonly [number, number, number];

/** The look (taste: materials, a guess not yet seen by David). Colours as displayed, 0..1; sizes in metres. */
export const FLOOR_LOOK = {
	/** The concrete's mean: today's flat floor (`SPACY_LOOK.floor`, #7b7d78). */
	concrete: [0x7b / 255, 0x7d / 255, 0x78 / 255] as RGB,
	/** Each slab's tone apart from the mean, at most. */
	slabTone: 0.035,
	/** A slab's side, and a sealed joint every this many slabs along the hall. */
	slab: 6,
	sealedEvery: 4,
	/** The saw cut's width and darkening; the sealed joint's. */
	cut: { width: 0.04, dark: 0.62 },
	sealed: { width: 0.1, dark: 0.45 },
	/** The concrete's mottling (a few metres across) and grain, as tone apart. */
	mottle: 0.04,
	grain: 0.025,
	/** The paint: yellow lines, off-white numbers. */
	yellow: [0.83, 0.66, 0.2] as RGB,
	white: [0.82, 0.81, 0.77] as RGB,
	/** A painted line's width; a bay's margin round the box it holds. */
	line: 0.2,
	bayMargin: 1.5,
	rigMargin: 2.5,
	/** The walkway: its middle in from the street side wall, its width between its lines. */
	walkway: { v: 30, width: 2.4 },
	/** A stencilled number, drawn long down the line of sight as road words are: its glyph height and width, stroke, and the stencil's gap at each joint. */
	digit: { height: 4.4, width: 2, stroke: 0.45, gap: 0.16, space: 0.7 },
	/** How much of the paint is scuffed off, at most. */
	wear: 0.45,
	/** Tyre marks: a tread's width, the track between a pair, their darkening at most. */
	tyre: { width: 0.28, track: 1.7, dark: 0.18 },
	/** Oil stains: darkening at most, and a blot's radius range. */
	oil: { dark: 0.32, r0: 0.4, r1: 1.6 }
} as const;

/** The hall's frame in the world: its corner (u = v = 0) on plan, its axes, and its size along each. */
export interface FloorFrame {
	readonly origin: readonly [number, number];
	/** Unit along the hall's front (u) and in from its street side (v), on plan (x, z). */
	readonly s: readonly [number, number];
	readonly w: readonly [number, number];
	readonly length: number;
	readonly depth: number;
}

export function floorFrame(h: SpacyHangar): FloorFrame {
	const o = h.out;
	const s: [number, number] = [o[1], -o[0]];
	const w: [number, number] = [-o[0], -o[1]];
	const r = h.hall;
	const alongX = Math.abs(s[0]) > 0.5;
	const length = alongX ? r.x1 - r.x0 : r.z1 - r.z0;
	const depth = alongX ? r.z1 - r.z0 : r.x1 - r.x0;
	const cx = (r.x0 + r.x1) / 2,
		cz = (r.z0 + r.z1) / 2;
	return {
		origin: [
			cx - (s[0] * length) / 2 - (w[0] * depth) / 2,
			cz - (s[1] * length) / 2 - (w[1] * depth) / 2
		],
		s,
		w,
		length,
		depth
	};
}

/** A world point on plan in the hall's frame (u, v), metres. */
export function toFloor(f: FloorFrame, x: number, z: number): [number, number] {
	const dx = x - f.origin[0],
		dz = z - f.origin[1];
	return [dx * f.s[0] + dz * f.s[1], dx * f.w[0] + dz * f.w[1]];
}

/** A small seeded hash to 0..1. */
function hash(x: number, y: number, seed: number): number {
	let n =
		(Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed, 1442695041)) | 0;
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	n ^= n >>> 16;
	return (n >>> 0) / 4294967296;
}

/** Smooth value noise, -1..1, on a lattice `cell` texels apart. */
function noiseField(width: number, height: number, cell: number, seed: number): Float32Array {
	const out = new Float32Array(width * height);
	const gw = Math.ceil(width / cell) + 2,
		gh = Math.ceil(height / cell) + 2;
	const grid = new Float32Array(gw * gh);
	for (let j = 0; j < gh; j++)
		for (let i = 0; i < gw; i++) grid[j * gw + i] = hash(i, j, seed) * 2 - 1;
	const fade = (t: number) => t * t * (3 - 2 * t);
	for (let y = 0; y < height; y++) {
		const gy = y / cell,
			j = Math.floor(gy),
			ty = fade(gy - j);
		for (let x = 0; x < width; x++) {
			const gx = x / cell,
				i = Math.floor(gx),
				tx = fade(gx - i);
			const a = grid[j * gw + i]!,
				b = grid[j * gw + i + 1]!,
				c = grid[(j + 1) * gw + i]!,
				d = grid[(j + 1) * gw + i + 1]!;
			out[y * width + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
		}
	}
	return out;
}

/** A stencil digit as seven bars (a top, b upper right, c lower right, d bottom, e lower left, f upper left, g middle). */
const SEGMENTS: Record<string, string> = {
	'0': 'abcdef',
	'1': 'bc',
	'2': 'abged',
	'3': 'abgcd',
	'4': 'fgbc',
	'5': 'afgcd',
	'6': 'afgedc',
	'7': 'abc',
	'8': 'abcdefg',
	'9': 'abcdfg'
};

/** A digit's bars as boxes in glyph space (x right, y up, from its foot's left corner), metres. */
function digitBars(ch: string): [number, number, number, number][] {
	const { height: H, width: W, stroke: t, gap: g } = FLOOR_LOOK.digit;
	const mid = H / 2;
	const bars: Record<string, [number, number, number, number]> = {
		a: [t + g, W - t - g, H - t, H],
		d: [t + g, W - t - g, 0, t],
		g: [t + g, W - t - g, mid - t / 2, mid + t / 2],
		f: [0, t, mid + t / 2 + g, H - g],
		b: [W - t, W, mid + t / 2 + g, H - g],
		e: [0, t, g, mid - t / 2 - g],
		c: [W - t, W, g, mid - t / 2 - g]
	};
	return [...(SEGMENTS[ch] ?? '')].map((k) => bars[k]!);
}

/** What the floor's painted layout is, in the hall's frame: boxes of paint and where the stains go. */
export interface FloorPlan {
	/** Painted boxes in (u, v): u0 u1 v0 v1, and their colour. */
	readonly paint: readonly { u0: number; u1: number; v0: number; v1: number; colour: RGB }[];
	/** Where the oil stains gather: middle (u, v) and how far round. */
	readonly stains: readonly { u: number; v: number; r: number }[];
	/** Tyre tracks: each a path of (u, v) points, a pair of treads along it. */
	readonly tracks: readonly (readonly [number, number][])[];
}

/** The floor's markings for a hangar (`marked`): its bays, walkway, numbers, stains and tracks. */
export function floorPlan(h: SpacyHangar): FloorPlan {
	const L = FLOOR_LOOK;
	const f = floorFrame(h);
	const paint: { u0: number; u1: number; v0: number; v1: number; colour: RGB }[] = [];
	const stains: { u: number; v: number; r: number }[] = [];
	const tracks: [number, number][][] = [];
	const lw = L.line;
	const outline = (u0: number, u1: number, v0: number, v1: number, colour: RGB = L.yellow) => {
		paint.push({ u0, u1, v0, v1: v0 + lw, colour });
		paint.push({ u0, u1, v0: v1 - lw, v1, colour });
		paint.push({ u0, u1: u0 + lw, v0: v0 + lw, v1: v1 - lw, colour });
		paint.push({ u0: u1 - lw, u1, v0: v0 + lw, v1: v1 - lw, colour });
	};
	// A number read upright from the street side, looking in (+v): its glyphs run along -u.
	const number = (text: string, u: number, v0: number) => {
		const { width: W, space } = L.digit;
		const run = text.length * W + (text.length - 1) * space;
		let x = 0;
		for (const ch of text) {
			for (const [x0, x1, y0, y1] of digitBars(ch)) {
				const a = u + run / 2 - (x + x0),
					b = u + run / 2 - (x + x1);
				paint.push({
					u0: Math.min(a, b),
					u1: Math.max(a, b),
					v0: v0 + y0,
					v1: v0 + y1,
					colour: L.white
				});
			}
			x += W + space;
		}
	};
	const D = SPACY.destroidBox,
		V = SPACY.veritechBox;
	let bay = 1;
	const pad = h.pad;
	const [pu0, pv0] = toFloor(f, pad.x0, pad.z0),
		[pu1, pv1] = toFloor(f, pad.x1, pad.z1);
	const padU = (pu0 + pu1) / 2,
		padFar = Math.max(pv0, pv1),
		padNear = Math.min(pv0, pv1);
	// The walkway: two lines along the hall, short of its end walls.
	const wv = L.walkway.v,
		ww = L.walkway.width / 2;
	paint.push({ u0: 3, u1: f.length - 3, v0: wv - ww - lw, v1: wv - ww, colour: L.yellow });
	paint.push({ u0: 3, u1: f.length - 3, v0: wv + ww, v1: wv + ww + lw, colour: L.yellow });
	// And up to it from the lift's hazard strip (1.2 m round the pit).
	const from = padFar + 1.2;
	if (from < wv - ww - lw) {
		paint.push({ u0: padU - ww - lw, u1: padU - ww, v0: from, v1: wv - ww - lw, colour: L.yellow });
		paint.push({ u0: padU + ww, u1: padU + ww + lw, v0: from, v1: wv - ww - lw, colour: L.yellow });
	}
	for (const d of h.destroids) {
		const [u, v] = toFloor(f, d.x, d.z);
		const hu = D.width / 2 + L.bayMargin,
			hv = D.depth / 2 + L.bayMargin;
		const v0 = Math.max(v - hv, wv + ww + lw + 0.6),
			v1 = Math.min(v + hv, f.depth - 1.5);
		outline(u - hu, u + hu, v0, v1);
		number(String(bay++).padStart(2, '0'), u, v0 + 0.8);
		stains.push({ u: u - 4, v, r: 3.5 }, { u: u + 4, v, r: 3.5 }, { u, v: v - 3, r: 4 });
	}
	for (const r of h.veritechs) {
		const [u, v] = toFloor(f, r.x, r.z);
		const hu = V.width / 2 + L.rigMargin,
			hv = V.depth / 2 + L.rigMargin;
		const v0 = Math.max(v - hv, 1.5),
			v1 = Math.min(v + hv, wv - ww - lw - 0.6);
		outline(u - hu, u + hu, v0, v1);
		number(String(bay++).padStart(2, '0'), u, v1 - L.digit.height - 0.8);
		stains.push({ u, v, r: 3 }, { u: u + (u < padU ? 6 : -6), v: v - 5, r: 2 });
		// A tug's tracks from the lift out to the rig, curving in.
		const side = Math.sign(u - padU);
		const pts: [number, number][] = [];
		const a: [number, number] = [padU + side * 4, (padNear + padFar) / 2];
		const b: [number, number] = [(padU + u) / 2, v + 9];
		const c: [number, number] = [u, v + 2];
		for (let k = 0; k <= 32; k++) {
			const t = k / 32,
				m = 1 - t;
			pts.push([
				m * m * a[0] + 2 * m * t * b[0] + t * t * c[0],
				m * m * a[1] + 2 * m * t * b[1] + t * t * c[1]
			]);
		}
		tracks.push(pts);
	}
	// Down the aisle between the rigs and the Destroids, a little off the walkway.
	for (const dv of [-3.2, 4.4]) {
		const pts: [number, number][] = [];
		for (let k = 0; k <= 48; k++) {
			const u = 8 + ((f.length - 16) * k) / 48;
			pts.push([u, wv + dv + Math.sin(u * 0.07 + dv) * 0.6]);
		}
		tracks.push(pts);
	}
	return { paint, stains, tracks };
}

/**
 * The floor's texels, RGBA, for a hangar and a look (`marked` or `slabs`), at
 * `FLOOR_TEXELS`, halved on low power. Engine-free; the same hangar gives the
 * same texels.
 */
export function floorTexels(
	h: SpacyHangar,
	look: Exclude<BunkerFloor, 'flat'>,
	lowPower = false
): { data: Uint8Array; width: number; height: number; frame: FloorFrame } {
	const L = FLOOR_LOOK;
	const k = lowPower ? 2 : 1;
	const width = FLOOR_TEXELS.width / k,
		height = FLOOR_TEXELS.height / k;
	const f = floorFrame(h);
	// Metres a texel, each way.
	const du = f.length / width,
		dv = f.depth / height;
	const seed = (h.building * 7919) | 0;
	const mottle = noiseField(width, height, Math.max(4, Math.round(3.5 / du)), seed + 1);
	const mottle2 = noiseField(width, height, Math.max(2, Math.round(0.9 / du)), seed + 2);
	// Tone and dark, and paint as colour and cover, per texel.
	const tone = new Float32Array(width * height);
	const dark = new Float32Array(width * height).fill(1);
	const pr = new Float32Array(width * height),
		pg = new Float32Array(width * height),
		pb = new Float32Array(width * height),
		pa = new Float32Array(width * height);
	const slab = L.slab;
	// Each joint's darkening at a distance (m) from its line: covered share of the texel, anti-aliased.
	const joint = (d: number, half: number, step: number) =>
		Math.max(0, Math.min(1, (half - Math.abs(d)) / step + 0.5));
	for (let j = 0; j < height; j++) {
		const v = (j + 0.5) * dv;
		const sv = Math.floor(v / slab);
		const ev = v - Math.round(v / slab) * slab;
		for (let i = 0; i < width; i++) {
			const u = (i + 0.5) * du;
			const su = Math.floor(u / slab);
			const n = j * width + i;
			const slabTone = (hash(su, sv, seed) * 2 - 1) * L.slabTone;
			const grain = (hash(i, j, seed + 3) * 2 - 1) * L.grain;
			tone[n] = slabTone + mottle[n]! * L.mottle + mottle2[n]! * L.mottle * 0.5 + grain;
			// Saw cuts every slab both ways; along the hall a sealed joint every few.
			const nu = Math.round(u / slab);
			const eu = u - nu * slab;
			const sealedU = nu % L.sealedEvery === 0;
			const cu = sealedU ? joint(eu, L.sealed.width / 2, du) : joint(eu, L.cut.width / 2, du);
			const cv = joint(ev, L.cut.width / 2, dv);
			const darkU = 1 - cu * (1 - (sealedU ? L.sealed.dark : L.cut.dark));
			const darkV = 1 - cv * (1 - L.cut.dark);
			dark[n] = Math.min(darkU, darkV);
		}
	}
	if (look === 'marked') {
		const plan = floorPlan(h);
		const wear = noiseField(width, height, Math.max(2, Math.round(0.35 / du)), seed + 4);
		for (const p of plan.paint) {
			const i0 = Math.max(0, Math.floor(p.u0 / du - 1)),
				i1 = Math.min(width - 1, Math.ceil(p.u1 / du + 1));
			const j0 = Math.max(0, Math.floor(p.v0 / dv - 1)),
				j1 = Math.min(height - 1, Math.ceil(p.v1 / dv + 1));
			for (let j = j0; j <= j1; j++) {
				const v = (j + 0.5) * dv;
				const cy = Math.max(0, Math.min(1, Math.min(v - p.v0, p.v1 - v) / dv + 0.5));
				if (cy <= 0) continue;
				for (let i = i0; i <= i1; i++) {
					const u = (i + 0.5) * du;
					const cx = Math.max(0, Math.min(1, Math.min(u - p.u0, p.u1 - u) / du + 0.5));
					const c = cx * cy;
					if (c <= 0) continue;
					const n = j * width + i;
					const a = Math.max(pa[n]!, c);
					pr[n] = p.colour[0];
					pg[n] = p.colour[1];
					pb[n] = p.colour[2];
					pa[n] = a;
				}
			}
		}
		// Scuffed: the paint thins where the wear noise is high.
		for (let n = 0; n < pa.length; n++)
			if (pa[n]! > 0) {
				const w = Math.max(0, Math.min(1, (wear[n]! + 0.15) * 1.6));
				pa[n] = pa[n]! * (1 - L.wear * w);
			}
		// Oil: blotchy stains, darker in the middle.
		const stain = new Float32Array(width * height);
		let s = 0;
		for (const st of plan.stains) {
			const blots = 5 + Math.floor(hash(s, 1, seed + 5) * 4);
			for (let b = 0; b < blots; b++, s++) {
				const a = hash(s, 2, seed + 5) * Math.PI * 2,
					d = Math.sqrt(hash(s, 3, seed + 5)) * st.r;
				const cu = st.u + Math.cos(a) * d,
					cv = st.v + Math.sin(a) * d;
				const r = L.oil.r0 + (L.oil.r1 - L.oil.r0) * hash(s, 4, seed + 5);
				const ia = Math.max(0, Math.floor((cu - r * 1.4) / du)),
					ib = Math.min(width - 1, Math.ceil((cu + r * 1.4) / du));
				const ja = Math.max(0, Math.floor((cv - r * 1.4) / dv)),
					jb = Math.min(height - 1, Math.ceil((cv + r * 1.4) / dv));
				for (let j = ja; j <= jb; j++)
					for (let i = ia; i <= ib; i++) {
						const n = j * width + i;
						const x = ((i + 0.5) * du - cu) / r,
							y = ((j + 0.5) * dv - cv) / r;
						const q = Math.hypot(x, y) + mottle2[n]! * 0.35;
						const e = Math.max(0, 1 - q);
						stain[n] = Math.min(1, stain[n]! + e * e * 0.8);
					}
			}
		}
		// Tyres: two treads along each path, faint, broken where the rubber wore thin.
		const tyre = new Float32Array(width * height);
		const T = L.tyre;
		for (const path of plan.tracks)
			for (let p = 0; p + 1 < path.length; p++) {
				const [au, av] = path[p]!,
					[bu, bv] = path[p + 1]!;
				const len = Math.hypot(bu - au, bv - av) || 1;
				const nu = -(bv - av) / len,
					nv = (bu - au) / len;
				const steps = Math.ceil(len / (du * 0.7));
				for (let q = 0; q <= steps; q++) {
					const t = q / steps;
					for (const side of [-1, 1]) {
						const cu = au + (bu - au) * t + nu * side * (T.track / 2),
							cv = av + (bv - av) * t + nv * side * (T.track / 2);
						const r = T.width / 2;
						const ia = Math.max(0, Math.floor((cu - r) / du)),
							ib = Math.min(width - 1, Math.ceil((cu + r) / du));
						const ja = Math.max(0, Math.floor((cv - r) / dv)),
							jb = Math.min(height - 1, Math.ceil((cv + r) / dv));
						for (let j = ja; j <= jb; j++)
							for (let i = ia; i <= ib; i++) {
								const x = (i + 0.5) * du - cu,
									y = (j + 0.5) * dv - cv;
								if (x * x + y * y <= r * r) tyre[j * width + i] = 1;
							}
					}
				}
			}
		for (let n = 0; n < tyre.length; n++) {
			const t = tyre[n]! * Math.max(0, Math.min(1, 0.8 + wear[n]! * 0.5));
			dark[n] = dark[n]! * (1 - L.oil.dark * stain[n]!) * (1 - T.dark * t);
			// Oil and rubber lie on the paint too.
			pa[n] = pa[n]! * (1 - 0.6 * stain[n]!) * (1 - 0.4 * t);
		}
	}
	const data = new Uint8Array(width * height * 4);
	const [r0, g0, b0] = L.concrete;
	for (let n = 0; n < width * height; n++) {
		const k2 = (1 + tone[n]!) * dark[n]!;
		const a = pa[n]!;
		const r = r0 * k2 * (1 - a) + pr[n]! * a * (0.92 + tone[n]!),
			g = g0 * k2 * (1 - a) + pg[n]! * a * (0.92 + tone[n]!),
			b = b0 * k2 * (1 - a) + pb[n]! * a * (0.92 + tone[n]!);
		data[n * 4] = Math.max(0, Math.min(255, Math.round(r * 255)));
		data[n * 4 + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
		data[n * 4 + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
		data[n * 4 + 3] = 255;
	}
	return { data, width, height, frame: f };
}
