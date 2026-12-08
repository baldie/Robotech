// Futuristic hull panelling (#207): three candidate looks for the SDF-1's
// sides, tower and gun booms, after David's references
// (assets/reference/wall_panel_external.jpg, wall_panel_internal.jpg).
//
// The plating of #183 (surfaces.ts SIDES, TOWER, BOOMS) is a regular 2:1
// grid at three scales, and from the deck and the spawn it reads as
// brickwork. The hull's own albedo maps play no part in that: they are flat
// paint masks (navy, grey, red), with no pattern in them (looks.ts PAINT).
// Every look here instead cuts each root cell unevenly (split.ts), then
// machines each piece:
//
// - a: machined panels: hierarchical seams, an inset channel with chamfered
//   corners in most pieces, bolt pairs at their corners;
// - b: trim-sheet panels: the same cuts, with a detail tile in most pieces,
//   drawn after the references (vent slats, perforation grids, hatches with a
//   clipped corner, bent channels, louvred grilles, bezels), turned to the
//   piece's long side and mirrored at random;
// - c: smooth plates: large plates with a few long, thin, dark panel lines,
//   anime style, and b's tiles scattered sparsely.
//
// All procedural, in world space, like the rest of the hull detail (index.ts):
// no textures, no downloads, no draw calls. `?panels=old` is the #183 plating.
// A taste call (constitution §2): the default is the guess shipped while the
// card waits; the deck is not touched (decision #188).
import {
	MOTIFS,
	MOTIF_HALF,
	ROOT_OFFSET,
	type Motif,
	type MotifRule,
	type SplitRule
} from './split';

/** An inset channel inside a piece: the reference's raised frames, with chamfered corners. */
export interface Frame {
	/** Metres from the piece's edge to the channel. */
	readonly inset: number;
	/** Channel width, metres. */
	readonly width: number;
	/** The corners' chamfer, metres. */
	readonly chamfer: number;
	readonly depth: number;
	/** Share of pieces that have one, 0-1. */
	readonly share: number;
	/** The plate inside the channel is lighter by this, 0-1: it stands proud. */
	readonly raise: number;
}

/** Bolt pairs at each corner of a piece. */
export interface Bolts {
	readonly radius: number;
	/** Metres from both edges to the corner bolt. */
	readonly inset: number;
	/** Metres from the corner bolt to its partner, along the piece's long side. */
	readonly gap: number;
	readonly depth: number;
}

export interface PanelPart {
	readonly split: SplitRule;
	/** Keeps parts with the same rule apart. */
	readonly salt: number;
	/** Seam width per cut level, metres: [0] also for the root cell's edges; the last repeats. */
	readonly seams: readonly number[];
	readonly depth: number;
	readonly bevel: number;
	readonly frame: Frame | null;
	readonly bolts: Bolts | null;
	readonly motifs: (MotifRule & { readonly depth: number }) | null;
	/** Albedo variation per piece, +- this. */
	readonly tone: number;
}

export type PanelsId = 'old' | 'a' | 'b' | 'c';

export interface PanelSet {
	readonly id: PanelsId;
	readonly name: string;
	/** Null: the part keeps the #183 plating. */
	readonly sides: PanelPart | null;
	readonly tower: PanelPart | null;
	readonly booms: PanelPart | null;
}

// --- a: machined panels -------------------------------------------------------

// Roots far larger than a panel, so their edges (the one regular grid here)
// come every few hundred metres, no stronger than the first cuts inside them.
const A_SIDES: PanelPart = {
	split: { root: [768, 512], levels: 7, minSize: 16, stop: 0.1, always: 3, across: 0.3, snap: 4 },
	salt: 1,
	seams: [1.8, 1.8, 1.5, 1.1, 0.8, 0.5, 0.35],
	depth: 0.5,
	bevel: 0.3,
	frame: { inset: 3.2, width: 0.6, chamfer: 5, depth: 0.45, share: 0.75, raise: 0.05 },
	bolts: { radius: 0.75, inset: 1.6, gap: 2.2, depth: 0.5 },
	motifs: null,
	tone: 0.02
};

const A_TOWER: PanelPart = {
	...A_SIDES,
	split: { root: [192, 320], levels: 5, minSize: 16, stop: 0.1, always: 3, across: 0.3, snap: 4 },
	salt: 2,
	seams: [1.4, 1.4, 1.1, 0.8, 0.5],
	frame: { ...A_SIDES.frame!, inset: 2.6, chamfer: 4 }
};

const A_BOOMS: PanelPart = {
	...A_SIDES,
	split: { root: [768, 160], levels: 5, minSize: 16, stop: 0.1, always: 2, across: 0.2, snap: 4 },
	salt: 3,
	seams: [2.0, 1.6, 1.0, 0.6, 0.4]
};

// --- b: trim-sheet panels -----------------------------------------------------

// Twice the size of the references' tiles at the hull's 5x scale, so they
// still read from the deck, a few hundred metres off.
const TILES = { share: 0.85, kinds: [...MOTIFS], margin: 3, minHalf: 3, scale: 2, depth: 0.6 };

const B_SIDES: PanelPart = {
	...A_SIDES,
	// Smaller pieces than a's, so the tiles cover the hull rather than dot it.
	split: { ...A_SIDES.split, minSize: 12, always: 4 },
	salt: 4,
	frame: { ...A_SIDES.frame!, share: 0.3 },
	motifs: TILES
};

const B_TOWER: PanelPart = { ...A_TOWER, salt: 5, frame: B_SIDES.frame, motifs: TILES };

const B_BOOMS: PanelPart = { ...A_BOOMS, salt: 6, frame: B_SIDES.frame, motifs: TILES };

// --- c: smooth plates, sparse detail ------------------------------------------

const SPARSE = {
	share: 0.35,
	kinds: ['vent', 'hatch', 'louvre', 'perf'] as Motif[],
	margin: 4,
	minHalf: 3,
	scale: 1.6,
	depth: 0.55
};

const C_SIDES: PanelPart = {
	split: { root: [1024, 640], levels: 6, minSize: 32, stop: 0.25, always: 2, across: 0.2, snap: 8 },
	salt: 7,
	seams: [1.2, 1.2, 1.0, 0.8, 0.6, 0.5],
	depth: 0.7,
	bevel: 0.15,
	frame: null,
	bolts: null,
	motifs: SPARSE,
	tone: 0.015
};

const C_TOWER: PanelPart = {
	...C_SIDES,
	split: { root: [256, 448], levels: 5, minSize: 32, stop: 0.25, always: 2, across: 0.2, snap: 8 },
	salt: 8,
	seams: [1.0, 1.0, 0.8, 0.6, 0.5]
};

const C_BOOMS: PanelPart = {
	...C_SIDES,
	split: { root: [1536, 160], levels: 4, minSize: 48, stop: 0.25, always: 2, across: 0.1, snap: 8 },
	salt: 9
};

export const PANELS: Readonly<Record<PanelsId, PanelSet>> = {
	old: { id: 'old', name: "Today's plating (#183)", sides: null, tower: null, booms: null },
	a: { id: 'a', name: 'Machined panels', sides: A_SIDES, tower: A_TOWER, booms: A_BOOMS },
	b: { id: 'b', name: 'Trim-sheet panels', sides: B_SIDES, tower: B_TOWER, booms: B_BOOMS },
	c: {
		id: 'c',
		name: 'Smooth plates, sparse detail',
		sides: C_SIDES,
		tower: C_TOWER,
		booms: C_BOOMS
	}
};

/** The guess shipped while the card waits (#207). */
export const DEFAULT_PANELS: PanelsId = 'a';

/** Reads `panels=` from a URL query string; unknown or missing values fall back to the default. */
export function pickPanels(search: string): PanelSet {
	const value = new URLSearchParams(search).get('panels')?.trim().toLowerCase();
	return value && Object.hasOwn(PANELS, value) ? PANELS[value as PanelsId] : PANELS[DEFAULT_PANELS];
}

/** Low-power devices keep the cuts and channels, two levels fewer, and drop bolts and tiles. */
export function panelsForDevice(set: PanelSet, lowPower: boolean): PanelSet {
	if (!lowPower) return set;
	const part = (p: PanelPart | null): PanelPart | null =>
		p
			? {
					...p,
					split: { ...p.split, levels: Math.max(1, p.split.levels - 2) },
					bolts: null,
					motifs: null
				}
			: null;
	return { ...set, sides: part(set.sides), tower: part(set.tower), booms: part(set.booms) };
}

/** True when the set draws anything of its own. */
export function panelsActive(set: PanelSet | null): set is PanelSet {
	return !!set && (!!set.sides || !!set.tower || !!set.booms);
}

// --- GLSL -------------------------------------------------------------------

const f = (n: number) => {
	const r = Math.round(n * 1e4) / 1e4;
	return Number.isInteger(r) ? r.toFixed(1) : String(r);
};
const vec2Of = (v: readonly number[]) => `vec2(${f(v[0]!)}, ${f(v[1]!)})`;
const darken = (cover: string, depth: number) =>
	`hullDark = 1.0 - (1.0 - hullDark) * (1.0 - ${cover} * ${f(depth)});`;
const weigh = (depth: number, weight: number) => Math.min(0.85, depth * weight);

/**
 * The helpers, after hullSeams and hullDot (index.ts). Integer hashing as in
 * split.ts; every function is called inside the part branches, so none takes
 * a derivative: the caller passes the pixel's footprint.
 */
export const PANEL_FUNCTIONS = /* glsl */ `
uint hullMix(uint x) {
	x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u;
	return x;
}
float hullRand(uint seed, uint k) { return float(hullMix(seed ^ (k * 0x9e3779b9u)) >> 8u) / 16777216.0; }
uint hullRootSeed(vec2 cell, uint salt) {
	uint a = hullMix(uint(int(cell.x) + ${ROOT_OFFSET}));
	uint b = hullMix(a + uint(int(cell.y) + ${ROOT_OFFSET}));
	return hullMix(b ^ (salt * 0x85ebca6bu));
}
// One cut of the piece [lo, hi], as split.ts leafAt; false where it stops.
// d: p's distance to the cut; ax its axis; span the piece's size along it;
// side: which side of the cut p is on, +1 the high side.
bool hullCut(vec2 p, inout vec2 lo, inout vec2 hi, inout uint seed, bool mayStop, float minSize,
		float stopP, float acrossP, float snap, out float d, out int ax, out float span, out float side) {
	d = 1e9; ax = 0; span = 1.0; side = 1.0;
	vec2 size = hi - lo;
	if (mayStop && hullRand(seed, 1u) < stopP) return false;
	int axis = size.x >= size.y ? 0 : 1;
	if (hullRand(seed, 2u) < acrossP) axis = 1 - axis;
	if (size[axis] < 2.0 * minSize) axis = 1 - axis;
	float s = size[axis];
	if (s < 2.0 * minSize) return false;
	float t = (0.2 + 0.6 * hullRand(seed, 3u)) * s;
	t = snap * floor(t / snap + 0.5);
	t = clamp(t, minSize, s - minSize);
	float at = lo[axis] + t;
	bool high = p[axis] >= at;
	if (high) lo[axis] = at; else hi[axis] = at;
	seed = hullMix(seed * 2u + (high ? 2u : 1u));
	d = abs(p[axis] - at); ax = axis; span = s; side = high ? 1.0 : -1.0;
	return true;
}
// A cut's seam: x its cover, faded to its mean once the pieces are a few
// pixels across; y the band either side of it that the bevel tilts.
vec2 hullCutLine(float d, float w, float fw, float span) {
	float fade = 1.0 - smoothstep(0.08, 0.2, fw / span);
	float line = mix(w / span, hullCover(vec2(d), vec2(0.5 * w), vec2(fw)).x, fade);
	float band = hullCover(vec2(d), vec2(1.5 * w), vec2(fw)).x * smoothstep(0.5, 2.0, 1.5 * w / fw);
	return vec2(line, band);
}
// A box of half-size b with its corners chamfered by c: signed distance, negative inside.
float hullChamfer(vec2 q, vec2 b, float c) {
	vec2 a = abs(q) - b;
	float box = length(max(a, 0.0)) + min(max(a.x, a.y), 0.0);
	return max(box, (abs(q.x) + abs(q.y) - (b.x + b.y - c)) * 0.70711);
}
// The same with only its (+, +) corner clipped, as the references' hatches.
float hullClipped(vec2 q, vec2 b, float c) {
	vec2 a = abs(q) - b;
	float box = length(max(a, 0.0)) + min(max(a.x, a.y), 0.0);
	return max(box, (q.x + q.y - (b.x + b.y - c)) * 0.70711);
}
// A line of width w along the zero of a signed distance d.
float hullOutline(float d, float w, float fw) { return hullCover(vec2(abs(d)), vec2(0.5 * w), vec2(fw)).x; }
// Inside a signed distance, filtered.
float hullInside(float d, float fw) { return 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d); }
// Dark slots of this duty across x at this pitch, faded to their mean under a few pixels.
float hullSlots(float x, float pitch, float duty, float fw) {
	float d = abs(fract(x / pitch) - 0.5) * pitch;
	float c = hullCover(vec2(d), vec2(0.5 * duty * pitch), vec2(fw)).x;
	return mix(duty, c, 1.0 - smoothstep(0.2, 0.45, fw / pitch));
}
float hullSegment(vec2 p, vec2 a, vec2 b) {
	vec2 pa = p - a, ba = b - a;
	return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
// One detail tile (split.ts MOTIFS), in its own frame: m metres from its
// centre, u along the panel's long side; e its half-size. x: dark cover; y:
// albedo shift (a lighter or darker plate).
vec2 hullMotif(int kind, vec2 m, vec2 e, float fw) {
	float dark = 0.0, shade = 0.0;
	if (kind == 0) {
		// Vent: a chamfered frame round a run of diagonal slats.
		float frame = hullChamfer(m, e, 0.4 * e.y);
		float inner = hullChamfer(m, e - 0.8, 0.4 * e.y);
		dark = max(hullOutline(frame, 0.3, fw), 0.9 * hullInside(inner, fw) * hullSlots(m.x + 0.9 * m.y, 1.4, 0.45, fw));
		shade = -0.06 * hullInside(frame, fw);
	} else if (kind == 1) {
		// Perforation grid: rows of holes, every other row shifted half a pitch.
		vec2 g = m / 1.1;
		g.x += 0.5 * mod(floor(g.y), 2.0);
		float d = length((fract(g) - 0.5) * 1.1);
		dark = hullInside(hullChamfer(m, e, 0.3 * e.y), fw) * hullDot(d, 0.28, fw, 0.2);
	} else if (kind == 2) {
		// Hatch: an outline with one corner clipped, a lighter door, a handle slot.
		float door = hullClipped(m, e, 0.7 * e.y);
		float handle = hullChamfer(m - vec2(-0.6 * e.x, 0.0), vec2(0.2, 0.9), 0.0);
		dark = max(hullOutline(door, 0.3, fw), 0.8 * hullInside(handle, fw));
		shade = 0.06 * hullInside(door, fw);
	} else if (kind == 3) {
		// Channel: a long raised strip that jogs across at 37 degrees, outlined, slotted down its middle.
		float a = 0.45 * e.y, k = 0.6 * e.y, x = e.x - 0.5 * e.y;
		float d = min(min(hullSegment(m, vec2(-x, -a), vec2(-k, -a)),
			hullSegment(m, vec2(-k, -a), vec2(k, a))), hullSegment(m, vec2(k, a), vec2(x, a)));
		float w = 0.4 * e.y;
		dark = max(hullOutline(d - w, 0.3, fw), 0.7 * hullOutline(d, 0.35, fw) * step(abs(m.x), x - 2.0));
		shade = 0.05 * hullInside(d - w, fw);
	} else if (kind == 4) {
		// Louvred grille: short slots across a framed strip.
		float frame = hullChamfer(m, e, 0.4);
		float inner = hullChamfer(m, e - vec2(0.8, 0.6), 0.0);
		dark = max(hullOutline(frame, 0.3, fw), 0.9 * hullInside(inner, fw) * hullSlots(m.x, 1.0, 0.5, fw));
	} else {
		// Bezel: a raised rim round an inset, darker panel.
		float outer = hullChamfer(m, e, 0.5 * e.y);
		float inner = hullChamfer(m, e - 1.0, 0.5 * e.y - 0.4);
		dark = max(hullOutline(outer, 0.3, fw), hullOutline(inner, 0.22, fw));
		shade = 0.05 * hullInside(outer, fw) - 0.1 * hullInside(inner, fw);
	}
	return vec2(dark, shade);
}
`;

const motifIndex = (m: Motif) => MOTIFS.indexOf(m);

/** The ternary chain that maps a drawn index to a tile kind and its largest half-size. */
function motifTable(kinds: readonly Motif[]): { kind: string; half: string } {
	let kind = `${motifIndex(kinds[kinds.length - 1]!)}`;
	let half = vec2Of(MOTIF_HALF[kinds[kinds.length - 1]!]);
	for (let i = kinds.length - 2; i >= 0; i--) {
		kind = `(pi == ${i} ? ${motifIndex(kinds[i]!)} : ${kind})`;
		half = `(pi == ${i} ? ${vec2Of(MOTIF_HALF[kinds[i]!])} : ${half})`;
	}
	return { kind, half };
}

/**
 * One part's panelling: the cuts down to its leaf, each with its seam; then
 * the leaf's channel, bolts and tile. hp, hfw, hfwm and the hull* outputs
 * are index.ts's.
 */
export function panelCode(part: PanelPart, weight = 1): string {
	const s = part.split;
	const seam = (i: number) => part.seams[Math.min(i, part.seams.length - 1)]!;
	let code = `
	{
		vec2 pR = ${vec2Of(s.root)};
		vec2 pCell = floor(hp / pR);
		vec2 lo = pCell * pR, hi = lo + pR;
		uint seed = hullRootSeed(pCell, ${part.salt}u);
		{
			vec2 c;
			vec4 r = hullSeams(hp, hfw, pR, ${f(seam(0))}, 0.0, c);
			${darken('r.x', weigh(part.depth, weight))}
			hullTilt += r.yz * ${f(part.bevel)};
		}
		bool live = true;
		float cd, cspan, cside;
		int cax;`;
	for (let i = 0; i < s.levels; i++) {
		code += `
		if (live) live = hullCut(hp, lo, hi, seed, ${i >= Math.max(1, s.always)}, ${f(s.minSize)}, ${f(s.stop)}, ${f(s.across)}, ${f(s.snap)}, cd, cax, cspan, cside);
		if (live) {
			vec2 l = hullCutLine(cd, ${f(seam(i))}, hfw[cax], cspan);
			${darken('l.x', weigh(part.depth, weight))}
			hullTilt[cax] -= cside * l.y * ${f((part.bevel * seam(i)) / seam(0))};
		}`;
	}
	code += `
		vec2 hh = 0.5 * (hi - lo), hq = hp - 0.5 * (lo + hi);
		float hmin = 2.0 * min(hh.x, hh.y);
		hullCell = lo;
		hullCellFade = 1.0 - smoothstep(0.15, 0.35, hfwm / hmin);
		hullTone = ${f(part.tone)};`;
	const fr = part.frame;
	if (fr) {
		code += `
		{
			// The inset channel, chamfered at the corners; the plate inside stands proud.
			float pick = float(hullRand(seed, 5u) < ${f(fr.share)}) * step(${f(2 * fr.inset + 2 * fr.chamfer + 2)}, hmin);
			vec2 b = hh - ${f(fr.inset)};
			float d = hullChamfer(hq, b, ${f(fr.chamfer)});
			float near = 1.0 - smoothstep(0.3, 0.7, hfwm / ${f(fr.inset)});
			float mean = ${f(fr.width)} * 4.0 * (b.x + b.y) / (4.0 * hh.x * hh.y);
			float line = mix(mean, hullOutline(d, ${f(fr.width)}, hfwm), near);
			${darken('pick * line', weigh(fr.depth, weight))}
			surfaceAlbedo *= 1.0 + ${f(fr.raise)} * pick * near * hullInside(d, hfwm);
		}`;
	}
	const b = part.bolts;
	if (b) {
		code += `
		{
			// Bolt pairs in every corner, along the piece's long side.
			vec2 a = hh - abs(hq) - ${f(b.inset)};
			vec2 g = hh.x >= hh.y ? vec2(${f(b.gap)}, 0.0) : vec2(0.0, ${f(b.gap)});
			float d = min(length(a), length(a - g));
			float mean = ${f(8 * Math.PI * b.radius * b.radius)} / (4.0 * hh.x * hh.y);
			float big = step(${f(4 * (b.inset + b.gap) + 2)}, hmin);
			// Isolated dots, so they may stay down to about two pixels across before going to their mean.
			float near = 1.0 - smoothstep(0.45, 0.9, hfwm / ${f(b.radius)});
			float bolt = 1.0 - smoothstep(${f(b.radius)} - 0.5 * hfwm, ${f(b.radius)} + 0.5 * hfwm, d);
			${darken('big * mix(mean, bolt, near)', weigh(b.depth, weight))}
		}`;
	}
	const m = part.motifs;
	if (m && m.kinds.length > 0 && m.share > 0) {
		const table = motifTable(m.kinds);
		code += `
		if (hullRand(seed, 6u) < ${f(m.share)}) {
			// A detail tile (split.ts placeMotif): along the long side, mirrored at random.
			bool along = hh.x >= hh.y;
			vec2 size = along ? 2.0 * hh : 2.0 * hh.yx;
			vec2 uv = along ? hq : hq.yx;
			int pi = int(hullRand(seed, 7u) * ${f(m.kinds.length)});
			int kind = ${table.kind};
			vec2 mx = ${f(m.scale)} * ${table.half};
			float hu = min(0.5 * size.x - ${f(m.margin)}, mx.x);
			float hv = min(min(0.5 * size.y - ${f(m.margin)}, mx.y), hu);
			if (hu >= ${f(m.minHalf)} && hv >= ${f(m.minHalf)}) {
				vec2 room = 0.5 * size - ${f(m.margin)} - vec2(hu, hv);
				vec2 c = (2.0 * vec2(hullRand(seed, 8u), hullRand(seed, 9u)) - 1.0) * room;
				vec2 fl = vec2(hullRand(seed, 10u) < 0.5 ? -1.0 : 1.0, hullRand(seed, 11u) < 0.5 ? -1.0 : 1.0);
				// Gone to a faint mean once the tile is a few pixels across.
				float near = 1.0 - smoothstep(0.12, 0.3, hfwm / hv);
				// Drawn at unit scale: the slats and holes grow with the tile.
				vec2 t = hullMotif(kind, (uv - c) * fl / ${f(m.scale)}, vec2(hu, hv) / ${f(m.scale)}, hfwm / ${f(m.scale)});
				float mean = 0.2 * hu * hv / (hh.x * hh.y);
				${darken('mix(mean, t.x, near)', weigh(m.depth, weight))}
				surfaceAlbedo *= 1.0 + near * t.y;
			}
		}`;
	}
	return (
		code +
		`
	}`
	);
}
