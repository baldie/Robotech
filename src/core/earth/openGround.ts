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
	// Stub (#2895).
	void [layout, boxes, fallen];
	return {
		standing: [],
		free: (p) => p,
		way: () => [],
		straight: () => true,
		out: (p) => p,
		height: () => 0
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
