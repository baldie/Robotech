/**
 * The land round the Earth town (#2891; the design is #2734): green and
 * overgrown in the middle, then bare concrete and the rubble of lots that fell
 * long ago, then sand to the edge. Three rings with no line between them, by
 * how far out a place is (`outwards`); the ground's shader (render/city/land)
 * reads the same numbers.
 *
 * What stands up from the flat ground is convex cut boxes (collision/cuts): low
 * dunes, slabs of old foundations, heaps of rubble. One list, `CityLayout.land`,
 * is drawn, walked on, driven over and shot at, so none of them can disagree.
 *
 * Engine-free, on random streams of its own. Every number is Scout's pick or
 * the builder's guess (taste:materials).
 */
import { seeded } from '../breach/random';
import { cutTop, type Cut } from '../collision/cuts';
import type { Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import { streetPavedAt, type CityLayout, type Prop, type Rect } from '../city/layout';
import { STORM, stormOut } from './stormRing';

/** How far out each ring runs, by `outwards` (m). Expanded to ~2.5x settlement ground area (#3815). */
export const RINGS = {
	/** The town's middle is a line this long each way along its main street, not a point. */
	spine: 145,
	/** Green up to the first, all gone by the second. */
	green: [115, 285],
	/** Bare sand from the first on, nothing else from the second. */
	sand: [335, 455]
} as const;

/**
 * How much there is to hide behind, all of it here: David is still to say how
 * much the overgrown town gives (#2891). Most in the middle, less among the
 * ruins, none on the sand.
 */
export const COVER = {
	/** Spots tried for a full-grown tree in the town: about half have room. */
	trees: 115,
	/** Small bushy trees in the yards. */
	saplings: 68,
	/** Fallen lots among the ruins, and the most heaps of rubble on one. */
	lots: 40,
	heaps: 2,
	/** How tall a heap stands (m). */
	heap: [1.2, 2.5]
} as const;

export const DUNES = {
	/** One to about this square of sand (m). */
	every: 56,
	/** Half its length (m), its breadth's share of that, and its height (m): never tall enough to hide a person. */
	long: [18, 38],
	broad: [0.42, 0.75],
	tall: [0.55, 1.35],
	/** None nearer the town than this (m, `outwards`), nor over the ground's edge. */
	from: 385,
	/** ...nor any part of one further out: the storm's heart (./storm) and deep soft sand stand on flat sand. */
	to: 865,
	/** Past this (m, `outwards`) every other square has none: the sand goes on a long way, and its triangles are counted. */
	sparse: 600
} as const;

/** An old foundation's top (m): under the pilot's step-up. */
const PLINTH = 0.22;
/** How far under the ground everything goes (m). */
const SUNK = 1;

/** `crater`: a length of the hive's rim (#4365, ./hive). */
export type MoundKind = 'dune' | 'plinth' | 'heap' | 'chunk' | 'crater';

export interface Mound {
	readonly kind: MoundKind;
	readonly box: Box;
	/** 0 to 1, its own. */
	readonly seed: number;
}

type Rnd = () => number;
const between = (rnd: Rnd, [a, b]: readonly [number, number]) => a + (b - a) * rnd();

/** How far out of the middle of town (x, z) is (m). */
export const outwards = (x: number, z: number): number =>
	Math.hypot(Math.max(Math.abs(x) - RINGS.spine, 0), z);

const smooth = ([a, b]: readonly [number, number], v: number) => {
	const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
	return t * t * (3 - 2 * t);
};
/** How green a place is, 1 in the middle of town to 0 among the ruins. */
export const greenAt = (x: number, z: number): number => 1 - smooth(RINGS.green, outwards(x, z));
/** How much of a place is sand, 0 to 1. */
export const sandAt = (x: number, z: number): number => smooth(RINGS.sand, outwards(x, z));

/** A plane's half-space, its normal made a unit. */
function cut(x: number, y: number, z: number, offset: number): Cut {
	const l = Math.hypot(x, y, z);
	return { normal: { x: x / l, y: y / l, z: z / l }, offset: offset / l };
}

/** A solid turned `yaw`, sunk in the ground, `tall` over it, inside `planes` (its own frame, y from the ground). */
function solid(
	at: { x: number; z: number },
	yaw: number,
	hx: number,
	hz: number,
	tall: number,
	planes: readonly Cut[]
): Box {
	const y = (tall - SUNK) / 2;
	return {
		center: { x: at.x, y, z: at.z },
		half: { x: hx, y: (tall + SUNK) / 2, z: hz },
		orientation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
		cuts: planes.map((p) => ({ normal: p.normal, offset: p.offset - p.normal.y * y }))
	};
}

/** Rings of a dune's flats: where on its slope (0 the crest, 1 its foot) and how many round. */
const FLATS = [
	[0.42, 6],
	[0.75, 10],
	[1, 12]
] as const;

/** A dune: flats laid against a low dome, so it is one convex solid. */
function duneAt(at: { x: number; z: number }, rnd: Rnd): Mound {
	const a = between(rnd, DUNES.long);
	const b = a * between(rnd, DUNES.broad);
	const tall = between(rnd, DUNES.tall);
	const planes = FLATS.flatMap(([r, n], k) =>
		Array.from({ length: n }, (_, i) => {
			const t = ((i + k / 2) / n) * Math.PI * 2;
			const u = r * Math.cos(t),
				v = r * Math.sin(t);
			return cut((2 * tall * u) / a, 1, (2 * tall * v) / b, tall * (1 + r * r));
		})
	);
	const yaw = rnd() * Math.PI;
	return {
		kind: 'dune',
		box: { ...solid(at, yaw, a * 1.06, b * 1.06, tall, planes), gentle: true },
		seed: rnd()
	};
}

/** A heap of rubble: steep, uneven sides under a slumped top. */
function heapAt(at: { x: number; z: number }, rnd: Rnd): Mound {
	const tall = between(rnd, COVER.heap);
	const a = 2 + tall * 1.3 + 1.3 * rnd();
	const b = a * (0.6 + 0.3 * rnd());
	const planes: Cut[] = [];
	const sides = 7;
	for (let i = 0; i < sides; i++) {
		const t = ((i + 0.7 * rnd()) / sides) * Math.PI * 2;
		const [c, s] = [Math.cos(t), Math.sin(t)];
		const foot = Math.hypot(a * c, b * s) * (0.8 + 0.2 * rnd());
		const steep = 0.7 + 0.45 * rnd();
		planes.push(cut(steep * c, 1, steep * s, steep * foot));
	}
	for (let i = 0; i < 4; i++) {
		const t = ((i + rnd()) / 4) * Math.PI * 2;
		const steep = 0.12 + 0.22 * rnd();
		planes.push(cut(steep * Math.cos(t), 1, steep * Math.sin(t), tall * (0.9 + 0.12 * rnd())));
	}
	return {
		kind: 'heap',
		box: { ...solid(at, rnd() * Math.PI, a, b, tall, planes), rubble: true },
		seed: rnd()
	};
}

/** A lump of wall half buried in a heap, its broken top aslant. */
function chunkAt(at: { x: number; z: number }, tall: number, rnd: Rnd): Mound {
	const hx = 0.7 + 1.1 * rnd();
	const hz = 0.25 + 0.35 * rnd();
	const slant = (rnd() - 0.5) * 0.8;
	const planes = [cut(slant, 1, 0, tall - Math.abs(slant) * hx)];
	return {
		kind: 'chunk',
		box: { ...solid(at, rnd() * Math.PI, hx, hz, tall, planes), rubble: true },
		seed: rnd()
	};
}

/** What a house stood on: a slab with its corners gone. */
function plinthAt(
	at: { x: number; z: number },
	yaw: number,
	hx: number,
	hz: number,
	rnd: Rnd
): Mound {
	const planes: Cut[] = [];
	for (const [sx, sz] of [
		[1, 1],
		[-1, 1],
		[-1, -1],
		[1, -1]
	] as const) {
		if (rnd() < 0.25) continue;
		const lean = 0.5 + rnd();
		planes.push(cut(sx * lean, 0, sz, lean * hx + hz - (0.6 + 2.6 * rnd()) * Math.max(1, lean)));
	}
	return { kind: 'plinth', box: solid(at, yaw, hx, hz, PLINTH, planes), seed: rnd() };
}

/** The highest top of the solids `boxes` over (x, z), or 0, the flat ground. */
function topOf(boxes: Iterable<Box>, x: number, z: number): number {
	let top = 0;
	for (const b of boxes) {
		const { cos, sin } = reachOf(b).yaw!;
		const dx = x - b.center.x,
			dz = z - b.center.z;
		const lx = dx * cos - dz * sin,
			lz = dx * sin + dz * cos;
		if (Math.abs(lx) > b.half.x || Math.abs(lz) > b.half.z) continue;
		const t = cutTop(b, lx, lz);
		if (t !== null) top = Math.max(top, b.center.y + t);
	}
	return top;
}

/** Every solid of the land for `seed`, off the roads, `houses` and `props` it is given. */
export function townLand(
	seed: number,
	ground: Rect,
	roads: readonly Rect[],
	houses: readonly Rect[],
	props: readonly Prop[]
): Mound[] {
	const out: Mound[] = [];
	// The ruins: fallen lots between the green and the sand, the way in along the main street left open.
	const rnd = seeded((seed ^ 0x28910a) >>> 0);
	const lots: { x: number; z: number; r: number }[] = [];
	const nearRect = (p: { x: number; z: number }, r: Rect, by: number) =>
		p.x > r.x0 - by && p.x < r.x1 + by && p.z > r.z0 - by && p.z < r.z1 + by;
	for (let k = 0; lots.length < COVER.lots && k < 3000; k++) {
		const reach = RINGS.sand[0] + 25;
		const at = {
			x: (rnd() * 2 - 1) * (reach + RINGS.spine),
			z: (rnd() * 2 - 1) * reach
		};
		const hx = 6 + 3.5 * rnd(),
			hz = 4.5 + 3 * rnd();
		const r = Math.hypot(hx, hz);
		const d = outwards(at.x, at.z);
		if (d < RINGS.green[1] - 25 || d > reach || Math.abs(at.z) < 12 + r) continue;
		if ([...roads, ...houses].some((q) => nearRect(at, q, r + 6))) continue;
		if (lots.some((q) => Math.hypot(q.x - at.x, q.z - at.z) < q.r + r + 9)) continue;
		if (props.some((p) => p.y === 0 && Math.hypot(p.x - at.x, p.z - at.z) < r + 3)) continue;
		lots.push({ ...at, r });
		// Square to the streets, as the houses still standing are, or nearly.
		const yaw = (rnd() < 0.5 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.12;
		out.push(plinthAt(at, yaw, hx, hz, rnd));
		const heaps = 1 + Math.floor(rnd() * COVER.heaps);
		for (let i = 0; i < heaps; i++) {
			const t = rnd() * Math.PI * 2;
			const foot = {
				x: at.x + Math.cos(t) * hx * 0.4 * (i + 0.5),
				z: at.z + Math.sin(t) * hz * 0.4 * (i + 0.5)
			};
			const heap = heapAt(foot, rnd);
			out.push(heap);
			for (let c = 2 + Math.floor(rnd() * 3); c > 0; c--) {
				const q = rnd() * Math.PI * 2;
				const spot = {
					x: foot.x + Math.cos(q) * heap.box.half.x * 0.45,
					z: foot.z + Math.sin(q) * heap.box.half.z * 0.45
				};
				const top = topOf([heap.box], spot.x, spot.z);
				out.push(chunkAt(spot, top + 0.35 + 0.6 * rnd(), rnd));
			}
		}
	}
	// The sand: low dunes, one to a square, anywhere in it.
	const sea = seeded((seed ^ 0x28910b) >>> 0);
	const { every } = DUNES;
	for (let x = ground.x0; x < ground.x1; x += every)
		for (let z = ground.z0; z < ground.z1; z += every) {
			const at = { x: x + sea() * every, z: z + sea() * every };
			const dune = duneAt(at, sea);
			const { x: rx, z: rz } = reachOf(dune.box);
			const [far, half] = [outwards(at.x, at.z), dune.box.half.x];
			if (far < DUNES.from + half || far > DUNES.to - half) continue;
			if (stormOut(at.x, at.z) + half > STORM.from) continue;
			if (far > DUNES.sparse && Math.round((x + z - ground.x0 - ground.z0) / every) % 2) continue;
			if (at.x - rx < ground.x0 || at.x + rx > ground.x1) continue;
			if (at.z - rz < ground.z0 || at.z + rz > ground.z1) continue;
			out.push(dune);
		}
	return out;
}

/** Side (m) of the squares `landTop` sorts the land into. */
const CELL = 32;
const GRIDS = new WeakMap<readonly Mound[], Map<number, Box[]>>();
const cellOf = (v: number) => Math.floor(v / CELL);
const keyOf = (i: number, k: number) => (i + 512) * 1024 + k + 512;

/** The land's top at (x, z) over the flat ground (m): 0 where nothing rises, and in a place with no land of its own. */
export function landTop(layout: Pick<CityLayout, 'land'>, x: number, z: number): number {
	const { land } = layout;
	if (!land) return 0;
	let grid = GRIDS.get(land);
	if (!grid) {
		GRIDS.set(land, (grid = new Map()));
		for (const { box: b } of land) {
			const r = reachOf(b);
			for (let i = cellOf(b.center.x - r.x); i <= cellOf(b.center.x + r.x); i++)
				for (let k = cellOf(b.center.z - r.z); k <= cellOf(b.center.z + r.z); k++) {
					const list = grid.get(keyOf(i, k));
					if (list) list.push(b);
					else grid.set(keyOf(i, k), [b]);
				}
		}
	}
	const here = grid.get(keyOf(cellOf(x), cellOf(z)));
	return here ? topOf(here, x, z) : 0;
}

/** How far the hive's crater runs from its middle (m): ./hive `HIVE.reach`, which reads this file. */
export const CRATER = 80;

/**
 * What a foot or a round meets on the open land: soft (the grass's sounds and
 * scuffs) in the green and on the sand, which has none of its own; hard on the
 * streets, the rubble and the bare concrete between.
 */
export function landSurface(
	layout: Pick<CityLayout, 'streets' | 'land' | 'hive'>,
	x: number,
	z: number
): 'grass' | 'concrete' {
	// What the hive's crater (#4365) threw up is loose earth.
	if (layout.hive && Math.hypot(layout.hive.x - x, layout.hive.z - z) < CRATER) return 'grass';
	let onRoad = false;
	for (const s of layout.streets) {
		const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
		if (Math.abs(across - s.at) < s.width / 2 && along > s.from && along < s.to) {
			if (streetPavedAt(s, along)) return 'concrete';
			onRoad = true;
		}
	}
	if (onRoad) return 'grass';
	if (sandAt(x, z) > 0.5) return 'grass';
	return greenAt(x, z) > 0.5 && landTop(layout, x, z) === 0 ? 'grass' : 'concrete';
}
