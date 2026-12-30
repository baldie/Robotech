/**
 * The birds on the Earth town's roofs (#3239): a few small flocks that burst
 * off the roof or the tree they sit on when something comes through, wheel
 * round once, and settle further away. A running Cyclone, a shot, a blast and
 * an Invid passing close send them up; somebody walking does not. So the empty
 * town answers to you, says how loud you just were, and now and then says where
 * something else is moving. The Invid take no notice of them.
 *
 * Invented set dressing (Canon.md has no page on Earth's wildlife), and never
 * aboard the SDF-1: David saved birds for Earth.
 *
 * Here is where they may sit, what one flock is, and the way it flies. A flock
 * is a record of the perch it sits on or is bound for and when it went up, so
 * where it is now is a question of the run's clock, and nothing is stepped while
 * nobody scares it. What scares them in a run is ./birdStep's. Each bird of a
 * flock is the picture's own (render/city/birdView).
 *
 * Engine-free, on a random stream of its own, so nothing else in the town moves.
 * Kept by David, standard on Earth (#3598).
 */
import { seeded } from '../breach/random';
import type { Building, CityLayout, Part, Rect, Street } from '../city/layout';
import { isTreeItem, itemSize } from '../city/kits';
import { PARAPET } from '../city/roofs';
import type { CitySim } from '../city/simCity';
import { streetProps } from '../city/street';
import type { Vec3 } from '../math';
import { isRuinId } from './ruinPlans';

export const BIRDS = {
	/** How many flocks, and how many places there are for them to sit. */
	flocks: 5,
	perches: 18,
	/** A flock goes up for a running Cyclone this near on the plan (m), and for an Invid. */
	engine: 40,
	invid: 16,
	/** ...for a shot fired this near, or one that lands this near (m). */
	shot: 60,
	hit: 18,
	/** ...and for anything that blows up, or a house coming down (m). */
	bang: 110,
	/** It settles at least this far from whatever scared it, where it can (m). */
	clear: 60,
	/** It wheels round a ring this wide (m, half across), this high over the higher of its two perches, at this speed (m/s). */
	ring: 18,
	lift: 15,
	speed: 15
} as const;

export type BirdTuning = { readonly [K in keyof typeof BIRDS]: number };

type Spot = { readonly x: number; readonly z: number };

/** Somewhere a flock may sit: the middle of a line of birds along a roof's edge, or the very top of a tree's round crown. */
export interface Perch extends Vec3 {
	readonly kind: 'roof' | 'tree';
	/** The house it is on, by its place among the town's; or the tree, by its id in the street. */
	readonly of: number;
	/** The way it looks out (radians, 0 = +z), and how far the line runs each way, square to that, or how far they sit round a tree's top (m). */
	readonly yaw: number;
	readonly half: number;
}

/** One flock. */
export interface Flock {
	/** The perch it sits on, or is flying to. */
	readonly at: number;
	/** The perch it last left, and the run's clock (ms) as it did. Absent: it has never been up. */
	readonly from?: number;
	readonly upAt?: number;
}

/** Something that sends up every flock within `reach` m of it on the plan. */
export interface Scare extends Spot {
	readonly reach: number;
}

/** A tree tall enough to sit in: its highest point, and its size. */
export interface TallTree extends Vec3 {
	readonly id: number;
	readonly scale: number;
}

const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const TURN = 2 * Math.PI;

/** How near a roof's edge they sit (m), how far from its corners, and the longest their line runs each way. */
const EDGE = { in: 0.3, corner: 1, half: 2.8 } as const;
/** Trees: how far round one's top they sit, at size 1 (m), and the least size of one. */
const TREE = { half: 1.1, grown: 0.8 } as const;
/** Where the highest point of each of the grove's trees stands off its trunk, x and z (m), read off the baked kit. Any other tree's is over it. */
const CROWNS: Readonly<Record<string, readonly [number, number]>> = {
	'grove/a': [-0.1, 0.1],
	'grove/b': [-0.1, -0.3],
	'grove/c': [-0.2, -0.3],
	'grove/d': [0.4, 0.4],
	'grove/e': [-0.5, -0.3],
	'grove/f': [0.5, 0.1],
	'grove/g': [0.6, -1.4],
	'grove/h': [-0.5, 0.7],
	'grove/i': [-0.5, 0.2],
	'grove/j': [0.2, -0.5]
};
/** How far a crown falls away `r` m from its top (m): they are all much of a roundness. */
export const crownDrop = (r: number): number => 0.42 * r * r;
/** No two perches are nearer than the last of these (m); the first flocks sit as far apart as there is room for. */
const APART = [70, 45, 25] as const;

/** How far (x, z) is off `s`'s middle line. */
function offStreet(s: Street, { x, z }: Spot): number {
	const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
	return Math.hypot(across - s.at, Math.max(s.from - along, 0, along - s.to));
}

const OPPOSITE = { x0: 'x1', x1: 'x0', z0: 'z1', z1: 'z0' } as const;
const YAWS = { x0: -Math.PI / 2, x1: Math.PI / 2, z0: Math.PI, z1: 0 } as const;

/** The part a roof is the top of: the last, but on a pre-built home (#2912) its highest slant, up to the ridge: no chimney's cap (#3494). */
const roofPart = ({ parts, prefab }: Building): Part =>
	prefab ? parts.reduce((a, b) => (b.slope && b.y1 > a.y1 ? b : a), parts.at(-1)!) : parts.at(-1)!;

/** The line along one edge of a roof: over the street it is nearest, or, on a slanted one, its high edge. */
function roofEdge(part: Part, parapet: boolean, of: number, streets: readonly Street[]): Perch {
	const { x0, x1, z0, z1 }: Rect = part;
	const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
	const middle = {
		x0: { x: x0 + EDGE.in, z: mz },
		x1: { x: x1 - EDGE.in, z: mz },
		z0: { x: mx, z: z0 + EDGE.in },
		z1: { x: mx, z: z1 - EDGE.in }
	};
	const sides = ['x0', 'x1', 'z0', 'z1'] as const;
	const off = (s: (typeof sides)[number]) =>
		Math.min(...streets.map((street) => offStreet(street, middle[s])));
	const side = part.slope
		? OPPOSITE[part.slope.side]
		: sides.reduce((a, b) => (off(b) < off(a) ? b : a));
	const long = side === 'x0' || side === 'x1' ? z1 - z0 : x1 - x0;
	return {
		...middle[side],
		y: part.y1 + (parapet ? PARAPET.height : 0),
		kind: 'roof',
		of,
		yaw: YAWS[side],
		half: Math.min(EDGE.half, long / 2 - EDGE.corner)
	};
}

/**
 * The places in the town a flock may sit, the first `flocks` of them where they
 * start: the first is the roof nearest `start`, so the Cyclone's first start is
 * answered; the rest spread over the town.
 */
export function layPerches(
	town: Pick<CityLayout, 'seed' | 'buildings' | 'streets'>,
	trees: readonly TallTree[],
	start: Spot,
	t: BirdTuning = BIRDS
): Perch[] {
	const rnd = seeded((town.seed ^ 0x3239_b1d) >>> 0);
	const roofs = town.buildings.flatMap((b, k) => {
		// Standing ruins (#3405) are open shells, trusses or broken roofs: flocks perch on houses and trees.
		if (b.prefab && isRuinId(b.prefab.id)) return [];
		return [roofEdge(roofPart(b), b.parapet, k, town.streets)];
	});
	const tops = trees.map(({ x, y, z, id, scale }): Perch => ({
		x,
		y,
		z,
		kind: 'tree',
		of: id,
		yaw: rnd() * TURN,
		half: TREE.half * scale
	}));
	if (!roofs.length) return [];
	// Every place in an order of its own, whatever comes of it.
	const order = [...roofs, ...tops]
		.map((p) => ({ p, by: rnd() }))
		.sort((a, b) => a.by - b.by)
		.map(({ p }) => p);
	const laid = [roofs.reduce((a, b) => (gap(b, start) < gap(a, start) ? b : a))];
	const fill = (most: number, apart: number) => {
		for (const p of order)
			if (laid.length < most && laid.every((o) => gap(o, p) >= apart)) laid.push(p);
	};
	for (const apart of APART) fill(t.flocks, apart);
	fill(t.perches, APART[2]);
	return laid;
}

/** The trees of `sim`'s town a flock may sit in: the grown ones, none of its saplings. */
export const townTrees = (sim: CitySim): TallTree[] =>
	streetProps(sim).flatMap(({ item, x, y, z, yaw, scale }, id) => {
		if (!isTreeItem(item) || scale < TREE.grown) return [];
		// Dead trees in the outer ruins and desert trees stand past the town's flocks (#3407).
		if (
			item === 'nature/dead-tree' ||
			item === 'nature/dead-desert-tree' ||
			item === 'nature/joshua-tree'
		)
			return [];
		const [ox, oz] = CROWNS[item] ?? [0, 0];
		const [s, c] = [Math.sin(yaw) * scale, Math.cos(yaw) * scale];
		const top = y + itemSize(item)[1] * scale;
		return [{ id, x: x + ox * c + oz * s, y: top, z: z + oz * c - ox * s, scale }];
	});

/** The perches of `sim`'s town: the rules' and the picture's are this one list. */
export const birdPerches = (sim: CitySim): Perch[] =>
	layPerches(sim.layout, townTrees(sim), sim.spawn.position);

/** The flocks as a run starts: each on a perch of its own, the first ones. */
export const flocksAtStart = (perches: readonly Perch[], t: BirdTuning = BIRDS): Flock[] =>
	perches.slice(0, t.flocks).map((_, at) => ({ at }));

/** How long a flock is up between `a` and `b` (ms): once round, and the way there. */
export const flightMs = (a: Spot, b: Spot, t: BirdTuning = BIRDS): number =>
	((TURN * t.ring + gap(a, b)) / t.speed) * 1000;

/** How long `f` has been in the air at `clock`, and how long it will be (ms). Null: it sits. */
export function aloft(
	f: Flock,
	perches: readonly Perch[],
	clock: number,
	t: BirdTuning = BIRDS
): { readonly ms: number; readonly of: number } | null {
	if (f.from === undefined || f.upAt === undefined) return null;
	const ms = clock - f.upAt;
	const of = flightMs(perches[f.from]!, perches[f.at]!, t);
	return ms < of ? { ms, of } : null;
}

/** Where on the way from `a` to `b` a bird is, `share` of its time in the air gone (0 to 1): up at once, round, and down. */
export function flightAt(a: Vec3, b: Vec3, share: number, t: BirdTuning = BIRDS): Vec3 {
	const k = Math.min(1, Math.max(0, share));
	// Quick off the roof, and slowing to its feet.
	const u = 1 - (1 - k) ** 1.35;
	const far = gap(a, b);
	const [dx, dz] = far > 0 ? [(b.x - a.x) / far, (b.z - a.z) / far] : [1, 0];
	// Once round a ring that touches the way there, over where it sat, and then along it.
	const round = TURN * t.ring;
	const gone = u * (round + far);
	const turn = Math.min(1, gone / round) * TURN;
	const way = Math.max(0, gone - round);
	const [ahead, aside] = [Math.sin(turn) * t.ring + way, (1 - Math.cos(turn)) * t.ring];
	const top = Math.max(a.y, b.y) + t.lift;
	const line = a.y + (b.y - a.y) * u;
	const high = Math.sin(Math.PI * u ** 0.7);
	return {
		x: a.x + dx * ahead - dz * aside,
		y: line + (top - line) * high,
		z: a.z + dz * ahead + dx * aside
	};
}

/**
 * Every flock a step on: one that sits within reach of a scare, or on a perch
 * that is `gone`, goes up, for the nearest free perch clear of what scared it,
 * or the one furthest from it. The same list where none does.
 */
export function stepFlocks(
	flocks: readonly Flock[],
	perches: readonly Perch[],
	scares: readonly Scare[],
	gone: (p: Perch) => boolean,
	clock: number,
	t: BirdTuning = BIRDS
): readonly Flock[] {
	let out: Flock[] | null = null;
	flocks.forEach((f, k) => {
		if (aloft(f, perches, clock, t)) return;
		const here = perches[f.at]!;
		const by = scares.filter((s) => gap(s, here) <= s.reach);
		if (!by.length && !gone(here)) return;
		const now = (out ??= [...flocks]);
		const taken = new Set(now.map((o) => o.at));
		const off = (p: Perch) => Math.min(Infinity, ...scares.map((s) => gap(s, p)));
		const free = perches
			.map((p, at) => ({ p, at, off: off(p), way: gap(p, here) }))
			.filter(({ p, at }) => !taken.has(at) && !gone(p));
		const clear = free.filter((p) => p.off >= t.clear);
		const to = clear.length
			? clear.reduce((a, b) => (b.way < a.way ? b : a))
			: free.length
				? free.reduce((a, b) => (b.off > a.off ? b : a))
				: null;
		// Nowhere left to go: round, and back.
		now[k] = { at: to?.at ?? f.at, from: f.at, upAt: clock };
	});
	return out ?? flocks;
}

/** Flocks on the Earth town's roofs: always on (kept, #3239, #3598); `?birds=off` is only a debug kill switch. A `sim` switch: they are part of the run. */
export const pickBirds = (search: string): boolean =>
	new URLSearchParams(search).get('birds')?.trim().toLowerCase() !== 'off';
