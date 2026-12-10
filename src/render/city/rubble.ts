// A fallen building's rubble (#454): a low heap on its own footprint, its crest
// slumped one way, with a few slabs of the building lying tipped on it. Flat
// faces and ink, the city's own cel look; no physics, no per-building art
// (#10's model A). Engine-free.
//
// It never costs more than the building it replaces: `rubble` is handed the
// triangles the building drew and stays within them, so the swap happens inside
// the building's own index range (ruinView.ts) and the city's triangle line
// (build.test) is unchanged.
import { seeded } from '../../core/breach/random';
import { pileRectAt, type RubbleShape } from '../../core/city/ruin';
import { Geo, P, rgb, scaleRGB, type FaceStyle, type RGB, type V3 } from './geometry';

/** How the rubble is coloured. Taste call (materials): the #454 card's options. */
export interface RubbleLook {
	/** The concrete the heap is mostly made of. */
	readonly concrete: RGB;
	/** How much of the building's own colour is in the heap. */
	readonly wallShare: number;
	/** The heap's shade: a pile in its own shadow. */
	readonly heap: number;
	/** The slabs' faces, against the building's colour (1 its own). */
	readonly slab: number;
	/** Slabs' sides, against their faces. */
	readonly edge: number;
}

export type RubbleLookId = 'a' | 'b' | 'c';

export const RUBBLE_LOOKS: Readonly<Record<RubbleLookId, RubbleLook>> = {
	/** A (shipped): a pale concrete heap with the building's colour in it, slabs of its own walls. */
	a: { concrete: rgb('#b9b0a2'), wallShare: 0.4, heap: 0.86, slab: 1, edge: 0.72 },
	/** B: plain grey concrete, heap and slabs alike: the building's colour gone. */
	b: { concrete: rgb('#a9a9a6'), wallShare: 0, heap: 0.92, slab: 0, edge: 0.75 },
	/** C: scorched: a dark, sooty heap, the slabs' colour burnt down. */
	c: { concrete: rgb('#6b625c'), wallShare: 0.2, heap: 0.85, slab: 0.55, edge: 0.6 }
};

/** `?rubble=b|c` (Options > Experimental, the #537 card): which look; A otherwise. */
export function pickRubbleLook(search: string): RubbleLookId {
	const raw = new URLSearchParams(search).get('rubble')?.trim().toLowerCase();
	return raw === 'b' || raw === 'c' ? raw : 'a';
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A quad facing `out`, whichever way its corners were listed. */
function facing(g: Geo, a: V3, b: V3, c: V3, d: V3, out: V3, style: FaceStyle) {
	// Geo.quad's normal is cross(d - a, b - a).
	if (dot(cross(sub(d, a), sub(b, a)), out) >= 0) g.quad(a, b, c, d, style);
	else g.quad(a, d, c, b, style);
}

/** The heap's ring sizes, in triangles: sides plus the crest's fan. */
const HEAP = [
	{ n: 8, tris: 8 * 2 + 3 * 2 },
	{ n: 6, tris: 6 * 2 + 2 * 2 },
	{ n: 4, tris: 4 * 2 + 1 * 2 }
] as const;
/** A tipped slab: five faces, its bottom never seen. */
const SLAB_TRIS = 10;
/** The most slabs, however big the pile. */
const SLABS_MAX = 9;

/** The fewest triangles a pile can be drawn in. */
export const RUBBLE_MIN_TRIS = HEAP[HEAP.length - 1]!.tris;

/** Points round a rect, anticlockwise from above, `n` of them (4, 6 or 8). */
function ring(x0: number, x1: number, z0: number, z1: number, n: number): [number, number][] {
	const mx = (x0 + x1) / 2,
		mz = (z0 + z1) / 2;
	if (n === 4)
		return [
			[x0, z0],
			[x0, z1],
			[x1, z1],
			[x1, z0]
		];
	if (n === 6)
		return [
			[x0, z0],
			[x0, z1],
			[mx, z1],
			[x1, z1],
			[x1, z0],
			[mx, z0]
		];
	return [
		[x0, z0],
		[x0, mz],
		[x0, z1],
		[mx, z1],
		[x1, z1],
		[x1, mz],
		[x1, z0],
		[mx, z0]
	];
}

/**
 * Draws the pile into `g` in at most `budget` triangles (never fewer than
 * RUBBLE_MIN_TRIS: every building draws more). `wall` is the building's
 * colour. Returns the triangles drawn.
 */
export function rubble(
	g: Geo,
	shape: RubbleShape,
	wall: RGB,
	budget: number,
	look: RubbleLook = RUBBLE_LOOKS.a
): number {
	const start = g.triangleCount;
	const rnd = seeded(Math.floor(shape.seed * 2 ** 31) + 1);
	const { foot, ground, height, crest } = shape;
	const mix = (a: RGB, b: RGB, k: number): RGB => [
		a[0] + (b[0] - a[0]) * k,
		a[1] + (b[1] - a[1]) * k,
		a[2] + (b[2] - a[2]) * k
	];
	const seed = shape.seed;
	const heapColour = scaleRGB(mix(look.concrete, wall, look.wallShare), look.heap);
	const heap: FaceStyle = { color: heapColour, pattern: P.plain, seed };
	const slabColour = look.slab > 0 ? scaleRGB(wall, look.slab) : scaleRGB(look.concrete, 1.04);
	const slabFace: FaceStyle = { color: slabColour, pattern: P.panel, seed };
	const slabEdge: FaceStyle = { color: scaleRGB(slabColour, look.edge), pattern: P.plain, seed };

	const shapeOf = HEAP.find((h) => h.tris <= budget) ?? HEAP[HEAP.length - 1]!;
	const n = shapeOf.n;
	// The foot spills a little past the walls, unevenly; the crest's points rise unevenly.
	const spill = () => 0.3 + 1.2 * rnd();
	const base = ring(foot.x0, foot.x1, foot.z0, foot.z1, n).map(([x, z]): V3 => {
		const cx = (foot.x0 + foot.x1) / 2,
			cz = (foot.z0 + foot.z1) / 2;
		const dx = Math.sign(x - cx),
			dz = Math.sign(z - cz);
		const s = spill();
		return [x + dx * s, ground, z + dz * s];
	});
	const top = ring(
		crest.x - crest.hx,
		crest.x + crest.hx,
		crest.z - crest.hz,
		crest.z + crest.hz,
		n
	).map(([x, z]): V3 => [
		x + (rnd() - 0.5) * crest.hx * 0.5,
		ground + height * (0.7 + 0.3 * rnd()),
		z + (rnd() - 0.5) * crest.hz * 0.5
	]);
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		const a = base[i]!,
			b = base[j]!;
		const out: V3 = [(a[0] + b[0]) / 2 - crest.x, 0, (a[2] + b[2]) / 2 - crest.z];
		facing(g, a, b, top[j]!, top[i]!, out, heap);
	}
	// The crest: a fan of quads from its first point.
	for (let i = 1; i <= n - 3; i += 2)
		facing(g, top[0]!, top[i]!, top[i + 1]!, top[i + 2]!, [0, 1, 0], heap);

	// Slabs of the building lying tipped on the slopes, as many as its size and the budget allow.
	const area = (foot.x1 - foot.x0) * (foot.z1 - foot.z0);
	const want = Math.min(SLABS_MAX, 2 + Math.floor(area / 300));
	const room = Math.floor((budget - (g.triangleCount - start)) / SLAB_TRIS);
	for (let s = 0; s < Math.min(want, room); s++) {
		const up = 0.25 + 0.6 * rnd();
		const r = pileRectAt(shape, up);
		const x = r.x0 + (r.x1 - r.x0) * rnd();
		const z = r.z0 + (r.z1 - r.z0) * rnd();
		const y = ground + height * up * 0.85;
		const len = Math.min(14, 3 + Math.sqrt(area) * (0.12 + 0.18 * rnd()));
		const wid = len * (0.35 + 0.4 * rnd());
		const thick = 0.5 + 0.5 * rnd();
		slab(g, [x, y, z], len, wid, thick, rnd() * Math.PI, 0.25 + 0.6 * rnd(), slabFace, slabEdge);
	}
	return g.triangleCount - start;
}

/** A slab `len` by `wid` by `thick`, centred at `c`, turned `yaw`, tipped `tilt` about its width. */
function slab(
	g: Geo,
	c: V3,
	len: number,
	wid: number,
	thick: number,
	yaw: number,
	tilt: number,
	faceStyle: FaceStyle,
	edge: FaceStyle
) {
	const cy = Math.cos(yaw),
		sy = Math.sin(yaw);
	const ct = Math.cos(tilt),
		st = Math.sin(tilt);
	const at = (u: number, v: number, w: number): V3 => {
		// Tip about the local z (width) axis, then turn about y.
		const x1 = u * ct - v * st,
			y1 = u * st + v * ct;
		return [c[0] + x1 * cy + w * sy, c[1] + y1, c[2] - x1 * sy + w * cy];
	};
	const l = len / 2,
		h = thick / 2,
		w = wid / 2;
	const p = [
		at(-l, -h, -w),
		at(l, -h, -w),
		at(l, -h, w),
		at(-l, -h, w),
		at(-l, h, -w),
		at(l, h, -w),
		at(l, h, w),
		at(-l, h, w)
	] as const;
	const centre = (q: readonly V3[]): V3 => [
		(q[0]![0] + q[1]![0] + q[2]![0] + q[3]![0]) / 4 - c[0],
		(q[0]![1] + q[1]![1] + q[2]![1] + q[3]![1]) / 4 - c[1],
		(q[0]![2] + q[1]![2] + q[2]![2] + q[3]![2]) / 4 - c[2]
	];
	const quad = (a: V3, b: V3, cc: V3, d: V3, style: FaceStyle) =>
		facing(g, a, b, cc, d, centre([a, b, cc, d]), style);
	quad(p[4], p[5], p[6], p[7], faceStyle);
	quad(p[0], p[1], p[5], p[4], edge);
	quad(p[1], p[2], p[6], p[5], edge);
	quad(p[2], p[3], p[7], p[6], edge);
	quad(p[3], p[0], p[4], p[7], edge);
}
