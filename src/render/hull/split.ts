// Uneven panel subdivision for the SDF-1 hull (#207), kept free of Babylon so
// it can be tested in node. The shader (panels.ts panelShaderFunctions) runs
// the same steps per pixel, in GLSL: same hash, same order of draws, same
// rules, so these tests are the specification of what the GPU draws.
//
// Why: the plating of #183 is a regular 2:1 grid at three scales, and on the
// towers, legs and arms it reads as brickwork. David's references
// (assets/reference/wall_panel_*.jpg) have no running bond: one panel is cut
// unevenly, again and again, and each piece carries its own machined detail.
// So a root cell is cut in two at an uneven place, each half maybe cut again,
// down to a minimum size; each leaf may then carry one detail tile (a vent,
// a perforation grid, a hatch …) placed at random in it, turned to its long
// side and mirrored.

/** Cells are offset by this before hashing, so the shader hashes unsigned integers. */
export const ROOT_OFFSET = 32768;

/** A 32-bit integer mix (lowbias32): exact in JS with Math.imul, and in GLSL ES 3 with uint. */
export function hashMix(x: number): number {
	x >>>= 0;
	x ^= x >>> 16;
	x = Math.imul(x, 0x7feb352d);
	x ^= x >>> 15;
	x = Math.imul(x, 0x846ca68b);
	x ^= x >>> 16;
	return x >>> 0;
}

/** Draw number k from a seed: uniform in [0, 1) on a 24-bit grid, exact in float32 too. */
export function rand(seed: number, k: number): number {
	return (hashMix((seed ^ Math.imul(k, 0x9e3779b9)) >>> 0) >>> 8) / 16777216;
}

/** The seed of a root cell; `salt` keeps two parts with the same rule from sharing a layout. */
export function rootSeed(cx: number, cy: number, salt: number): number {
	const a = hashMix((cx + ROOT_OFFSET) >>> 0);
	const b = hashMix((a + cy + ROOT_OFFSET) >>> 0);
	return hashMix((b ^ Math.imul(salt, 0x85ebca6b)) >>> 0);
}

/** A child's seed: 1 for the low side of a cut, 2 for the high. */
export function childSeed(seed: number, high: boolean): number {
	return hashMix((Math.imul(seed, 2) + (high ? 2 : 1)) >>> 0);
}

export interface SplitRule {
	/** Root cell size in metres, [along, across] the plating's two axes. */
	readonly root: readonly [number, number];
	/** At most this many cuts from root to leaf. */
	readonly levels: number;
	/** No piece is cut narrower than this, metres. A multiple of `snap`. */
	readonly minSize: number;
	/** Chance to stop cutting at each level from `always` on. */
	readonly stop: number;
	/** The first this many levels always cut (at least 1), so no root is left a few huge plates. */
	readonly always: number;
	/** Chance to cut across the long side instead of along it (with no grain). */
	readonly across: number;
	/**
	 * A grain: the chance each cut is a vertical line (on axis 0), whatever the
	 * piece's shape, so a hull side becomes tall strips of uneven width, as in
	 * wall_panel_external.jpg, rather than courses. Null: cut the long side.
	 */
	readonly upright: number | null;
	/** Cuts land on this grid, metres, so pieces line up as if machined. */
	readonly snap: number;
}

export interface Cut {
	readonly level: number;
	readonly axis: 0 | 1;
	/** Where on the axis, metres. */
	readonly at: number;
	/** The size of the piece it cut, along its axis. */
	readonly span: number;
}

export interface Leaf {
	readonly lo: readonly [number, number];
	readonly hi: readonly [number, number];
	readonly seed: number;
	/** The cuts that made it, root first. */
	readonly splits: readonly Cut[];
}

/** Fractions of a piece a cut may land between: never the middle-only bond of brickwork. */
export const CUT_RANGE = [0.2, 0.8] as const;

/** The leaf of the subdivision that holds point p (metres on the plating). */
export function leafAt(p: readonly [number, number], rule: SplitRule, salt = 0): Leaf {
	const [rx, ry] = rule.root;
	const cx = Math.floor(p[0] / rx),
		cy = Math.floor(p[1] / ry);
	const lo: [number, number] = [cx * rx, cy * ry];
	const hi: [number, number] = [lo[0] + rx, lo[1] + ry];
	let seed = rootSeed(cx, cy, salt);
	const splits: Cut[] = [];
	for (let level = 0; level < rule.levels; level++) {
		const size = [hi[0] - lo[0], hi[1] - lo[1]];
		if (level >= Math.max(1, rule.always) && rand(seed, 1) < rule.stop) break;
		let axis: 0 | 1;
		if (rule.upright === null) {
			axis = size[0]! >= size[1]! ? 0 : 1;
			if (rand(seed, 2) < rule.across) axis = axis === 0 ? 1 : 0;
		} else {
			axis = rand(seed, 2) < rule.upright ? 0 : 1;
		}
		// With no grain, a piece too narrow one way is cut the other; with one, it is
		// left whole, so narrow strips stay strips instead of being chopped into courses.
		if (rule.upright === null && size[axis]! < 2 * rule.minSize) axis = axis === 0 ? 1 : 0;
		const span = size[axis]!;
		if (span < 2 * rule.minSize) break;
		let t = (CUT_RANGE[0] + (CUT_RANGE[1] - CUT_RANGE[0]) * rand(seed, 3)) * span;
		t = rule.snap * Math.floor(t / rule.snap + 0.5);
		t = Math.min(Math.max(t, rule.minSize), span - rule.minSize);
		const at = lo[axis] + t;
		splits.push({ level, axis, at, span });
		const high = p[axis] >= at;
		if (high) lo[axis] = at;
		else hi[axis] = at;
		seed = childSeed(seed, high);
	}
	return { lo, hi, seed, splits };
}

/** The detail tiles, after the references: see panels.ts for how each is drawn. */
export const MOTIFS = ['vent', 'perf', 'hatch', 'channel', 'louvre', 'bezel'] as const;
export type Motif = (typeof MOTIFS)[number];

/** Each tile's largest half-size, metres [along, across the panel's long side]. */
export const MOTIF_HALF: Readonly<Record<Motif, readonly [number, number]>> = {
	vent: [9, 4],
	perf: [6, 4],
	hatch: [7, 5],
	channel: [30, 4],
	louvre: [8, 3.5],
	bezel: [14, 7]
};

export interface MotifRule {
	/** Share of panels that carry a tile, 0-1. */
	readonly share: number;
	/** The kinds drawn from, evenly. */
	readonly kinds: readonly Motif[];
	/** Metres kept clear between a tile and its panel's edge. */
	readonly margin: number;
	/** No tile smaller than this half-size, metres. */
	readonly minHalf: number;
	/** Every tile drawn this many times its MOTIF_HALF size, slats and holes too. */
	readonly scale: number;
}

export interface Placement {
	readonly motif: Motif | null;
	/** The panel's long axis: the tile's u runs along it. */
	readonly long: 0 | 1;
	/** Centre, metres, as [u, v]: along the long axis, then across it. */
	readonly centre: readonly [number, number];
	/** Half-size, metres, [u, v]. */
	readonly half: readonly [number, number];
	/** Mirroring on u and v. */
	readonly flip: readonly [1 | -1, 1 | -1];
}

/** Where a leaf's detail tile goes, if it gets one. */
export function placeMotif(leaf: Leaf, rule: MotifRule): Placement {
	const seed = leaf.seed;
	const w = [leaf.hi[0] - leaf.lo[0], leaf.hi[1] - leaf.lo[1]];
	const long: 0 | 1 = w[0]! >= w[1]! ? 0 : 1;
	const across = long === 0 ? 1 : 0;
	const size = [w[long]!, w[across]!];
	const mid = [(leaf.lo[long] + leaf.hi[long]) / 2, (leaf.lo[across] + leaf.hi[across]) / 2];
	const flip: [1 | -1, 1 | -1] = [rand(seed, 10) < 0.5 ? -1 : 1, rand(seed, 11) < 0.5 ? -1 : 1];
	const none: Placement = { motif: null, long, centre: [mid[0]!, mid[1]!], half: [0, 0], flip };
	if (rule.kinds.length === 0 || rand(seed, 6) >= rule.share) return none;
	const motif = rule.kinds[Math.floor(rand(seed, 7) * rule.kinds.length)]!;
	const max = MOTIF_HALF[motif];
	const hu = Math.min(size[0]! / 2 - rule.margin, max[0] * rule.scale);
	const hv = Math.min(size[1]! / 2 - rule.margin, max[1] * rule.scale, hu);
	if (hu < rule.minHalf || hv < rule.minHalf) return none;
	const room = [size[0]! / 2 - rule.margin - hu, size[1]! / 2 - rule.margin - hv];
	const centre: [number, number] = [
		mid[0]! + (2 * rand(seed, 8) - 1) * room[0]!,
		mid[1]! + (2 * rand(seed, 9) - 1) * room[1]!
	];
	return { motif, long, centre, half: [hu, hv], flip };
}
