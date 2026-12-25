/**
 * Getting about on open ground (#2895): the way from one spot to another round
 * whatever stands there, for a body that keeps to no street. guide/roam walks a
 * grid of crossings; this crosses yards and sand, and goes round houses.
 *
 * What stands is read off the place's one box set (core/world), so a new kind
 * of building, ruin or trunk is in the way the moment it is in the world. Each
 * is a rect on plan grown by the body's own reach, and a shortest way bends
 * only at those rects' corners. Rects that overlap (a trunk by a wall) are one
 * lump, so nothing tries to squeeze between them. What is low is climbed over,
 * and a house that has come down is a pile to walk on.
 *
 * Engine-free, nothing random, no clock: the same world gives the same way.
 */
import { groundTop } from '../city/ground';
import type { CityLayout, Rect } from '../city/layout';
import { pileLieAt, rubbleShape, type RubbleShape } from '../city/ruin';
import { reachOf } from '../collision/reach';
import type { Vec3 } from '../math';
import { LAYER } from '../world/layers';
import { localeOf } from '../world/locale';
import { isGone, type World, type WorldBox } from '../world/world';

/** A spot on plan. */
export interface Spot {
	readonly x: number;
	readonly z: number;
}

export const OPEN_GROUND = {
	/** A body's middle keeps this far off what stands (m); its way is laid `clear` further out, so it never scrapes along. */
	body: 2.4,
	clear: 0.15,
	/** What is no taller than this it climbs over (m): a car, a van, a lamp post lying down. */
	climb: 2.1,
	/** It keeps this far in from the ground's edge (m). */
	edge: 5,
	/** Corners tried in one search before it settles for the nearest it got. */
	most: 160
} as const;

/** What a body on the ground could be stopped by: not the ground itself, nor what is under or over it. */
const STANDS = LAYER.BUILDING | LAYER.STRUCTURE | LAYER.CAR | LAYER.POST | LAYER.DRESSING;
/** Wider than this either way (m) is the place's own edge, which `edge` keeps to. */
const EDGE_WIDE = 200;

/** Something standing on the ground: its rect as built, and whose. */
export interface Standing extends Rect {
	readonly top: number;
	/** The building it is a part of; absent for anything else. */
	readonly building?: number;
}

export interface OpenGround {
	/** What it goes round, as it stands. */
	readonly standing: readonly Standing[];
	/** The nearest spot to `p` it can stand on: `p` itself when that is free. */
	free(p: Spot): Spot;
	/** Whether it could go straight from `a` to `b`. */
	straight(a: Spot, b: Spot): boolean;
	/** The spots to walk through from `a` to `b`, the last as near `b` as it can get; `a` is left out. */
	way(a: Spot, b: Spot): Spot[];
	/** `p` put back out of whatever it is inside, by the body's own reach. */
	out(p: Spot): Spot;
	/** How high what it walks on is at (x, z). */
	height(x: number, z: number): number;
}

const inside = (r: Rect, p: Spot) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;
const grown = (r: Rect, by: number): Rect => ({
	x0: r.x0 - by,
	x1: r.x1 + by,
	z0: r.z0 - by,
	z1: r.z1 + by
});
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** How far along a→b (0..1) the line first enters `r`'s inside; null when it never does. Along an edge is outside. */
function enters(r: Rect, a: Spot, b: Spot): number | null {
	let t0 = 0;
	let t1 = 1;
	const dx = b.x - a.x;
	const dz = b.z - a.z;
	if (Math.abs(dx) < 1e-9) {
		if (a.x <= r.x0 || a.x >= r.x1) return null;
	} else {
		const u = (r.x0 - a.x) / dx;
		const v = (r.x1 - a.x) / dx;
		t0 = Math.max(t0, Math.min(u, v));
		t1 = Math.min(t1, Math.max(u, v));
	}
	if (Math.abs(dz) < 1e-9) {
		if (a.z <= r.z0 || a.z >= r.z1) return null;
	} else {
		const u = (r.z0 - a.z) / dz;
		const v = (r.z1 - a.z) / dz;
		t0 = Math.max(t0, Math.min(u, v));
		t1 = Math.min(t1, Math.max(u, v));
	}
	return t1 - t0 > 1e-6 ? t0 : null;
}

/** `p` out of every one of `rects` it is inside, by the nearest side that is clear; itself when it is in none. */
function pushed(rects: readonly Rect[], p: Spot, pad: number): Spot {
	let at = p;
	for (let n = 0; n < 8; n++) {
		const r = rects.find((o) => inside(o, at));
		if (!r) return at;
		const sides = [
			{ x: r.x0 - pad, z: at.z },
			{ x: r.x1 + pad, z: at.z },
			{ x: at.x, z: r.z0 - pad },
			{ x: at.x, z: r.z1 + pad }
		].sort((a, b) => apart(a, at) - apart(b, at));
		at = sides.find((s) => !rects.some((o) => inside(o, s))) ?? sides[0]!;
	}
	return at;
}

/** A corner a way may bend at, and the lump it is of. */
interface Corner extends Spot {
	readonly lump: number;
}

/** Which rects overlap, as one number a lump. */
function lumpsOf(rects: readonly Rect[]): number[] {
	const lump = rects.map((_, k) => k);
	const root = (k: number): number => (lump[k] === k ? k : (lump[k] = root(lump[k]!)));
	rects.forEach((a, i) => {
		for (let j = i + 1; j < rects.length; j++) {
			const b = rects[j]!;
			if (a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0) lump[root(j)] = root(i);
		}
	});
	return rects.map((_, k) => root(k));
}

/**
 * The open ground of `layout` with `boxes` standing on it, less the buildings
 * `fallen`. Made for a world as it stands: `openGroundOf` keeps it.
 */
export function openGround(
	layout: CityLayout,
	boxes: readonly WorldBox[],
	fallen: readonly number[] = []
): OpenGround {
	const { ground } = localeOf(layout);
	const bounds = grown(ground, -OPEN_GROUND.edge);
	const standing: Standing[] = [];
	const low: Standing[] = [];
	for (const { box, layers, building } of boxes) {
		if (!(layers & STANDS)) continue;
		if (building !== undefined && fallen.includes(building)) continue;
		const r = reachOf(box);
		if (r.x > EDGE_WIDE || r.z > EDGE_WIDE) continue;
		const { center: c } = box;
		const top = c.y + r.y;
		const it: Standing = {
			x0: c.x - r.x,
			x1: c.x + r.x,
			z0: c.z - r.z,
			z1: c.z + r.z,
			top,
			...(building !== undefined ? { building } : {})
		};
		// Over its head: it walks under.
		if (c.y - r.y > OPEN_GROUND.climb + 1) continue;
		if (top - groundTop(layout, c.x, c.z) > OPEN_GROUND.climb) standing.push(it);
		else low.push(it);
	}
	const hard = standing.map((r) => grown(r, OPEN_GROUND.body));
	const wide = standing.map((r) => grown(r, OPEN_GROUND.body + OPEN_GROUND.clear));
	const lumps = lumpsOf(wide);
	const corners: Corner[] = wide.flatMap((r, k) =>
		[
			{ x: r.x0, z: r.z0 },
			{ x: r.x0, z: r.z1 },
			{ x: r.x1, z: r.z0 },
			{ x: r.x1, z: r.z1 }
		]
			.filter((c) => inside(bounds, c) && !wide.some((o) => inside(o, c)))
			.map((c) => ({ ...c, lump: lumps[k]! }))
	);
	const byLump = new Map<number, number[]>();
	corners.forEach((c, k) => {
		const list = byLump.get(c.lump);
		if (list) list.push(k);
		else byLump.set(c.lump, [k]);
	});
	const piles: RubbleShape[] = fallen.map((id) => rubbleShape(layout, id));

	/** The lump the line a→b first runs into; null when it is clear. */
	const blocker = (a: Spot, b: Spot): number | null => {
		let best = Infinity;
		let hit: number | null = null;
		for (let k = 0; k < wide.length; k++) {
			const t = enters(wide[k]!, a, b);
			if (t !== null && t < best) {
				best = t;
				hit = lumps[k]!;
			}
		}
		return hit;
	};
	const within = (p: Spot): Spot => ({
		x: Math.min(Math.max(p.x, bounds.x0), bounds.x1),
		z: Math.min(Math.max(p.z, bounds.z0), bounds.z1)
	});
	const free = (p: Spot) => pushed(wide, within(p), 1e-3);

	const way = (from: Spot, to: Spot): Spot[] => {
		const a = free(from);
		const b = free(to);
		const lead = a.x === from.x && a.z === from.z ? [] : [a];
		if (blocker(a, b) === null) return [...lead, b];
		// A* over the corners, each one's neighbours found as it is reached: the goal, or
		// the corners in sight of the lumps in the way to it.
		const g = new Map<number, number>();
		const back = new Map<number, number>();
		const open = new Set<number>();
		const done = new Set<number>();
		const START = -1;
		const GOAL = -2;
		const at = (k: number): Spot => (k === START ? a : k === GOAL ? b : corners[k]!);
		g.set(START, 0);
		open.add(START);
		let nearest = START;
		for (let n = 0; open.size && n < OPEN_GROUND.most; n++) {
			let best = START;
			let least = Infinity;
			for (const k of open) {
				const f = g.get(k)! + apart(at(k), b);
				if (f < least) {
					least = f;
					best = k;
				}
			}
			if (best === GOAL) break;
			open.delete(best);
			done.add(best);
			const here = at(best);
			if (apart(here, b) < apart(at(nearest), b)) nearest = best;
			const reach = (k: number) => {
				if (done.has(k)) return;
				const cost = g.get(best)! + apart(here, at(k));
				if (cost < (g.get(k) ?? Infinity) - 1e-9) {
					g.set(k, cost);
					back.set(k, best);
					open.add(k);
				}
			};
			const first = blocker(here, b);
			if (first === null) {
				reach(GOAL);
				continue;
			}
			const lumpsMet = [first];
			for (let i = 0; i < lumpsMet.length; i++)
				for (const k of byLump.get(lumpsMet[i]!) ?? []) {
					if (k === best) continue;
					const other = blocker(here, corners[k]!);
					if (other === null) reach(k);
					else if (!lumpsMet.includes(other)) lumpsMet.push(other);
				}
		}
		const out: Spot[] = [];
		let k: number | undefined = g.has(GOAL) ? GOAL : nearest;
		while (k !== undefined && k !== START) {
			out.unshift({ x: at(k).x, z: at(k).z });
			k = back.get(k);
		}
		return [...lead, ...out];
	};

	return {
		standing,
		free,
		way,
		straight: (a, b) => blocker(a, b) === null,
		out: (p) => pushed(hard, within(p), 0),
		height(x, z) {
			let y = groundTop(layout, x, z);
			for (const r of low) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) y = Math.max(y, r.top);
			for (const p of piles) y = Math.max(y, pileLieAt(p, x, z) ?? y);
			return y;
		}
	};
}

const made = new WeakMap<World, { readonly key: string; readonly ground: OpenGround }>();

/** `world`'s open ground as it stands now: made again only when a building comes down or a prop goes. */
export function openGroundOf(
	layout: CityLayout,
	world: World,
	fallen: (building: number) => boolean = () => false
): OpenGround {
	const down = layout.buildings.flatMap((_, k) => (fallen(k) ? [k] : []));
	const key = `${down.join()}:${world.gone?.size ?? 0}`;
	const kept = made.get(world);
	if (kept?.key === key) return kept.ground;
	const ground = openGround(
		layout,
		world.boxes.filter((e) => !isGone(world, e)),
		down
	);
	made.set(world, { key, ground });
	return ground;
}

/** `spot` at the height it stands at there. */
export const onGround = (ground: OpenGround, { x, z }: Spot): Vec3 => ({
	x,
	y: ground.height(x, z),
	z
});
