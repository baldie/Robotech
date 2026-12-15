/**
 * Drawn by the song, they run down the streets (#892). David, 2026-12-11:
 * "instead of the intruders floating over to the store when they hear the
 * music, have them run down the streets."
 *
 * When the song takes a Zentraedi on its legs (a battle pod, guide/lead
 * `walker`), its way to its spot before the stereo's shop is worked out
 * **once**, here: along the city's street grid (guide/roam's intersections,
 * the runs a superblock built over left out, #664), round the buildings, not
 * over them. It gets onto the grid at an intersection it can reach in a
 * straight line that crosses no building, and off it the same way to its
 * spot, so a shop on a dead end, a superblock court or the avenue is reached
 * too. core/cassette stepHeld then runs it along the route on its feet.
 *
 * Standard, as David asked; `?songrun=off` is the kill switch (they drift
 * over the roofs as before, #786). Engine-free.
 */
import { edgeKey } from '../city/ways';
import type { Rect } from '../city/layout';
import type { Vec3 } from '../math';

/** The street grid as guide/roam keeps it (RoamWorld): its lines and its closed runs. */
export interface StreetGraph {
	/** x of every street that runs along z, ascending. */
	readonly xs: readonly number[];
	/** z of every street that runs along x, ascending. */
	readonly zs: readonly number[];
	/** The runs a superblock built over (city/ways closedEdges): never run. */
	readonly closed?: ReadonlySet<number>;
}

/** The roof height on plan at (x, z): 0 over the street (core/run's cassette `tops`). */
export type Tops = (x: number, z: number) => number;

export const SONG_RUN = {
	/** Intersections tried to get onto the grid, and off it, nearest first. */
	near: 4,
	/** A straight line is clear if no building stands at any point this far apart along it (m). */
	sample: 4,
	/**
	 * It keeps this far to one side of a street's centre line (m), on the
	 * carriageway: off the boulevard's planted median (10 m), inside a 26 m
	 * street's kerb.
	 */
	lane: 9
} as const;

/** They run to the song (#892); false with `?songrun=off`, `0` or `false`. */
export function songRunEnabled(search: string): boolean {
	const word = new URLSearchParams(search).get('songrun')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(word === 'off' || word === '0' || word === 'false');
}

/** No building stands on the straight line on plan from `a` to `b`. */
export function clearLine(a: Vec3, b: Vec3, tops: Tops, sample: number = SONG_RUN.sample): boolean {
	const d = Math.hypot(b.x - a.x, b.z - a.z);
	const n = Math.max(1, Math.ceil(d / sample));
	for (let k = 0; k <= n; k++) {
		const f = k / n;
		if (tops(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f) > 0) return false;
	}
	return true;
}

const flat = (a: Vec3, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * The intersections nearest `p` (up to `near`) a straight line from `p`
 * reaches with no building on it; the nearest of all if none is clear.
 */
function gates(g: StreetGraph, p: Vec3, tops: Tops, near: number): number[] {
	const nz = g.zs.length;
	// The `near` nearest, kept in order as it goes: no sort of the whole grid.
	const best: { n: number; d: number }[] = [];
	for (let i = 0; i < g.xs.length; i++)
		for (let j = 0; j < nz; j++) {
			const d = Math.hypot(p.x - g.xs[i]!, p.z - g.zs[j]!);
			if (best.length === near && d >= best[near - 1]!.d) continue;
			let k = best.length;
			while (k > 0 && best[k - 1]!.d > d) k--;
			best.splice(k, 0, { n: i * nz + j, d });
			if (best.length > near) best.pop();
		}
	const point = (n: number): Vec3 => ({ x: g.xs[Math.floor(n / nz)]!, y: p.y, z: g.zs[n % nz]! });
	const clear = best.filter(({ n }) => clearLine(p, point(n), tops)).map(({ n }) => n);
	return clear.length ? clear : best.length ? [best[0]!.n] : [];
}

/**
 * The way on plan from `from` to `to` along the streets: the corners it
 * turns at, then `to` itself, every point at `to`'s height. Straight there
 * when no building stands between. Worked out once, when the song takes it.
 */
export function songRoute(
	g: StreetGraph,
	from: Vec3,
	to: Vec3,
	tops: Tops,
	near: number = SONG_RUN.near,
	lane: number = SONG_RUN.lane
): Vec3[] {
	const end: Vec3 = { x: to.x, y: to.y, z: to.z };
	if (!g.xs.length || !g.zs.length || clearLine(from, to, tops)) return [end];
	const nx = g.xs.length,
		nz = g.zs.length;
	const pos = (n: number) => ({ x: g.xs[Math.floor(n / nz)]!, z: g.zs[n % nz]! });
	const starts = gates(g, from, tops, near);
	const exits = new Map(gates(g, to, tops, near).map((n) => [n, flat(to, pos(n))]));
	// Dijkstra over the grid, from every way on to every way off.
	const total = nx * nz;
	const dist = new Float64Array(total).fill(Infinity);
	const prev = new Int32Array(total).fill(-1);
	const done = new Uint8Array(total);
	for (const s of starts) dist[s] = flat(from, pos(s));
	let best = -1,
		bestCost = Infinity;
	for (;;) {
		let u = -1;
		for (let n = 0; n < total; n++) if (!done[n] && dist[n]! < (u < 0 ? Infinity : dist[u]!)) u = n;
		if (u < 0 || dist[u]! >= bestCost) break;
		done[u] = 1;
		const off = exits.get(u);
		if (off !== undefined && dist[u]! + off < bestCost) {
			bestCost = dist[u]! + off;
			best = u;
		}
		const i = Math.floor(u / nz),
			j = u % nz;
		const p = pos(u);
		for (const [i2, j2] of [
			[i - 1, j],
			[i + 1, j],
			[i, j - 1],
			[i, j + 1]
		] as const) {
			if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= nz) continue;
			if (g.closed?.has(edgeKey(i, j, i2, j2))) continue;
			const v = i2 * nz + j2;
			const d = dist[u]! + flat({ ...p, y: 0 }, pos(v));
			if (d < dist[v]!) {
				dist[v] = d;
				prev[v] = u;
			}
		}
	}
	if (best < 0) return [end];
	const nodes: number[] = [];
	for (let n = best; n >= 0; n = prev[n]!) nodes.unshift(n);
	let pts: Vec3[] = nodes.map((n) => ({ ...pos(n), y: to.y }));
	// The corners only: drop the intersections it runs straight through.
	pts = pts.filter((p, k) => {
		const a = pts[k - 1],
			b = pts[k + 1];
		if (!a || !b) return true;
		return !((a.x === p.x && p.x === b.x) || (a.z === p.z && p.z === b.z));
	});
	// No running past and doubling back: an end corner goes if the line past it is clear.
	while (pts.length > 1 && clearLine(from, pts[1]!, tops)) pts.shift();
	while (pts.length > 1 && clearLine(pts[pts.length - 2]!, end, tops)) pts.pop();
	return [...keepToLane(pts, from, end, lane), end];
}

/**
 * Each corner moved `lane` metres to the same side of both streets it joins
 * (right of the way it runs), so it runs the carriageway, not the centre
 * line. A turn back on itself keeps its corner.
 */
function keepToLane(pts: readonly Vec3[], from: Vec3, end: Vec3, lane: number): Vec3[] {
	if (lane <= 0) return [...pts];
	const unit = (a: Vec3, b: Vec3) => {
		const d = flat(a, b);
		return d > 1 ? { x: (b.x - a.x) / d, z: (b.z - a.z) / d } : null;
	};
	return pts.map((p, k) => {
		const din = unit(pts[k - 1] ?? from, p);
		const dout = unit(p, pts[k + 1] ?? end);
		const a = din ?? dout,
			b = dout ?? din;
		if (!a || !b || a.x * b.x + a.z * b.z < -0.5) return p;
		// Right of each heading (x, z) is (-z, x); a square corner moves along both.
		const both = !!din && !!dout && Math.abs(a.x * b.x + a.z * b.z) < 0.5;
		const rx = -a.z + (both ? -b.z : 0),
			rz = a.x + (both ? b.x : 0);
		return { x: p.x + rx * lane, y: p.y, z: p.z + rz * lane };
	});
}

/** How far it runs along `route` from `start` (m, on plan). */
export function routeLength(start: Vec3, route: readonly Vec3[]): number {
	let d = 0,
		a = start;
	for (const b of route) {
		d += flat(a, b);
		a = b;
	}
	return d;
}

/**
 * Where it is `s` metres along `route` from `start`, on plan (at the route's
 * height), and the way it is heading there.
 */
export function alongRoute(
	start: Vec3,
	route: readonly Vec3[],
	s: number
): { at: Vec3; heading: Vec3 } {
	let a = start;
	let left = Math.max(0, s);
	for (const b of route) {
		const d = flat(a, b);
		const heading = d > 1e-6 ? { x: (b.x - a.x) / d, y: 0, z: (b.z - a.z) / d } : null;
		if (left <= d && heading)
			return { at: { x: a.x + heading.x * left, y: b.y, z: a.z + heading.z * left }, heading };
		left -= d;
		a = b;
	}
	const last = route[route.length - 1] ?? start;
	const prev = route.length > 1 ? route[route.length - 2]! : start;
	const d = flat(prev, last);
	return {
		at: { ...last },
		heading:
			d > 1e-6 ? { x: (last.x - prev.x) / d, y: 0, z: (last.z - prev.z) / d } : { x: 0, y: 0, z: 1 }
	};
}

const CELL = 32;
const cellKey = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);

/**
 * The roof height on plan at (x, z) over `buildings` (0 over the street):
 * the tallest part of any building whose lot holds the point, looked up by
 * `CELL` m cell, not swept over the whole city (#892: a route asks it some
 * hundreds of times).
 */
export function roofTops(
	buildings: readonly { lot: Rect; parts: readonly { y1: number }[] }[]
): Tops {
	const cells = new Map<number, number[]>();
	const heights = buildings.map((b) => Math.max(0, ...b.parts.map((p) => p.y1)));
	buildings.forEach(({ lot }, k) => {
		for (let cx = Math.floor(lot.x0 / CELL); cx <= Math.floor(lot.x1 / CELL); cx++)
			for (let cz = Math.floor(lot.z0 / CELL); cz <= Math.floor(lot.z1 / CELL); cz++) {
				const key = cellKey(cx, cz);
				const list = cells.get(key);
				if (list) list.push(k);
				else cells.set(key, [k]);
			}
	});
	return (x, z) => {
		const list = cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
		if (!list) return 0;
		let top = 0;
		for (const k of list) {
			const l = buildings[k]!.lot;
			if (x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1) top = Math.max(top, heights[k]!);
		}
		return top;
	};
}

/**
 * `?at=song`'s staging (#892, capture only): the `k`th junction 180 to 420 m
 * from `spot` with a building between them, the nearest first, so a pod
 * stood there runs the streets to it. Null if none.
 */
export function songStart(g: StreetGraph, spot: Vec3, tops: Tops, k: number): Vec3 | null {
	const all: { p: Vec3; d: number }[] = [];
	for (const x of g.xs)
		for (const z of g.zs) {
			const p = { x, y: 0, z };
			const d = flat(spot, p);
			if (d >= 180 && d <= 420 && !clearLine(p, spot, tops)) all.push({ p, d });
		}
	all.sort((a, b) => a.d - b.d);
	return all.length ? all[(k * 3) % all.length]!.p : null;
}
