// A model's collision baked from its geometry (#1525, David's A on #1506):
// boxes for its walls and slabs, slopes for its ramps, fitted to its solid
// parts. Engine-free; reads triangles (tools/assets/section `Triangles`, the
// pack's frame), nothing else. `prefab-collision.ts` runs it over the
// pre-built buildings and writes src/core/city/prefabCollision.ts, which core
// reads as plain data.
//
// How:
//  1. Voxels. Every triangle is rasterised into a grid of `CELL` cubes, each
//     touched cell solid: a skin, one or two cells thick.
//  2. Sealed. Air is what a flood from the grid's sides and top reaches through
//     cells no triangle touches; everything else is solid: a wall's cavity
//     between its skins, a slab's inside, a column's core. A sealed building's
//     rooms (the box its bake cut away, KitItem.hollow) are solid too: a sealed
//     building has no inside, so its doorways and windows are shut, not holes.
//  3. Ramps. A plane of upward-facing triangles steeper than a floor and
//     shallower than a wall, sloping along x or z, wide and long enough to walk
//     (`RAMP`), is a ramp: its slab's voxels are taken out and it is laid as a
//     run of wedges on its own plane, each with a level underside a slab's depth
//     under its low end, so the storey under it keeps its headroom.
//  4. Boxes. What is left is cut into boxes greedily (the longest run along x,
//     widened along z, then raised), merged where two share a whole face, and
//     each box face moved onto the model's own face where one lies in its
//     outermost cell (a low-poly model's walls are planes on the axes), so a
//     box stands on the drawn wall, not on the grid's.
//
// Its height grid for uneven ground (#1506) is for a later kit: no pre-built
// building stands on any.

import type { Triangles } from './section';

/** The grid's cube (m): a few cm of error before a face is snapped onto the model's. */
export const CELL = 0.1;

/** What makes a sloped plane a ramp. */
export const RAMP = {
	/** Steeper than a floor's (rise over run)... */
	minGrade: 0.05,
	/** ...shallower than a stair's or a roof's pitch. */
	maxGrade: 0.5,
	/** At least this wide and long (m). */
	minSide: 1.5,
	/** Its wedges at most this long (m) each, so the storey under it keeps its headroom. */
	piece: 2,
	/** A slab no thinner than this under its slope (m), whatever the voxels say... */
	minDepth: 0.2,
	/** ...and, for what its side faces leave beside it, no thicker than this. */
	maxDepth: 0.5
} as const;

/** How the solid is cut into boxes. */
export const BANDS = {
	/** A band ends where its plan changes by more than this share of it... */
	change: 0,
	/** ...and by more than this many cells (0.01 m² each). */
	cells: 16,
	/** A band's rectangles each cover at least this many cells the ones before left (0.08 m²: no mast, no post)... */
	least: 8,
	/** ...and no more than this many a band (48 since #1858: at 24 the parking garage's open stairwell left a column and a rail short). */
	max: 48,
	/** A notch in a layer's plan this many cells deep or less is filled (`filled`): a reveal, a bay. */
	notch: 2,
	/** Two boxes are merged into the box round both where it is solid but for this share of it. */
	slack: 0.02
} as const;

/** How a box's face is moved onto the model's own. */
export const SNAP = {
	/** As far in from its outermost cell's side as this (m)... */
	reach: 0.2,
	/** ...onto a plane of the model's covering at least this share of the face. */
	share: 0.1
} as const;

/** A box of a model's collision, in its own frame (the pack's, metres). */
export interface BakedBox {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
	/** A ramp's wedge: its top `drop` under y1 at `side`. */
	readonly slope?: { readonly side: 'x0' | 'x1' | 'z0' | 'z1'; readonly drop: number };
}

export interface BakeOptions {
	/** Rooms sealed shut, solid: a sealed building's (the box its bake cut away), a stair core's. */
	readonly sealed?: readonly {
		readonly min: readonly [number, number, number];
		readonly max: readonly [number, number, number];
	}[];
	/** What is no part of it (a sign, a mast): the triangles whose middle lies in one of these. */
	readonly leave?: readonly {
		readonly min: readonly [number, number, number];
		readonly max: readonly [number, number, number];
	}[];
}

const mm = (v: number) => Math.round(v * 1000) / 1000;

interface Grid {
	readonly x0: number;
	readonly y0: number;
	readonly z0: number;
	readonly nx: number;
	readonly ny: number;
	readonly nz: number;
}

function gridOf(t: Triangles): Grid {
	let x0 = Infinity,
		x1 = -Infinity,
		y0 = Infinity,
		y1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (let i = 0; i < t.length; i += 3) {
		x0 = Math.min(x0, t[i]!);
		x1 = Math.max(x1, t[i]!);
		y0 = Math.min(y0, t[i + 1]!);
		y1 = Math.max(y1, t[i + 1]!);
		z0 = Math.min(z0, t[i + 2]!);
		z1 = Math.max(z1, t[i + 2]!);
	}
	// Two cells of air round it on plan and over it; under it the ground (no air comes from there).
	const gx = Math.floor(x0 / CELL) - 2,
		gz = Math.floor(z0 / CELL) - 2,
		gy = Math.floor(Math.min(0, y0) / CELL);
	return {
		x0: gx * CELL,
		y0: gy * CELL,
		z0: gz * CELL,
		nx: Math.ceil(x1 / CELL) + 2 - gx + 1,
		ny: Math.ceil(y1 / CELL) + 2 - gy + 1,
		nz: Math.ceil(z1 / CELL) + 2 - gz + 1
	};
}

/**
 * Each cell of the grid a triangle touches: 1. Each triangle is walked over the
 * cells of its plan on the two axes it faces least along; in each cell its
 * projection overlaps (`e` past the cell's sides, so a skin is never porous), the
 * cells along the third axis between its plane's heights at the cell's corners
 * (kept within the triangle's own span) are marked.
 */
function rasterise(t: Triangles, g: Grid): Uint8Array {
	const out = new Uint8Array(g.nx * g.ny * g.nz);
	const o = [g.x0, g.y0, g.z0];
	const n = [g.nx, g.ny, g.nz];
	const stride = [1, g.nx * g.nz, g.nx];
	const e = 0.004;
	const P = [0, 0, 0, 0, 0, 0, 0, 0, 0];
	for (let i = 0; i < t.length; i += 9) {
		for (let k = 0; k < 9; k++) P[k] = t[i + k]! - o[k % 3]!;
		const ux = P[3]! - P[0]!,
			uy = P[4]! - P[1]!,
			uz = P[5]! - P[2]!;
		const vx = P[6]! - P[0]!,
			vy = P[7]! - P[1]!,
			vz = P[8]! - P[2]!;
		const N = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
		const an = N.map(Math.abs);
		const d = an[0]! >= an[1]! && an[0]! >= an[2]! ? 0 : an[1]! >= an[2]! ? 1 : 2;
		if (an[d]! < 1e-12) continue;
		const [a, b] = [0, 1, 2].filter((v) => v !== d) as [number, number];
		// The corners on the plan (a, b), and its plane: d = p + qa * a + qb * b.
		const A = [P[a]!, P[3 + a]!, P[6 + a]!],
			B = [P[b]!, P[3 + b]!, P[6 + b]!],
			D = [P[d]!, P[3 + d]!, P[6 + d]!];
		const qa = -N[a]! / N[d]!,
			qb = -N[b]! / N[d]!;
		const p0 = D[0]! - qa * A[0]! - qb * B[0]!;
		const dLo = Math.min(...D),
			dHi = Math.max(...D);
		const aLo = Math.min(...A),
			aHi = Math.max(...A),
			bLo = Math.min(...B),
			bHi = Math.max(...B);
		const ia0 = Math.max(0, Math.floor((aLo - e) / CELL)),
			ia1 = Math.min(n[a]! - 1, Math.floor((aHi + e) / CELL));
		const ib0 = Math.max(0, Math.floor((bLo - e) / CELL)),
			ib1 = Math.min(n[b]! - 1, Math.floor((bHi + e) / CELL));
		// The triangle's edges on the plan, each as a line the triangle lies on one side of.
		const edges: number[] = [];
		const area = (A[1]! - A[0]!) * (B[2]! - B[0]!) - (A[2]! - A[0]!) * (B[1]! - B[0]!);
		for (let k = 0; k < 3; k++) {
			const k1 = (k + 1) % 3;
			// Inside where na * a + nb * b <= c.
			let na = B[k1]! - B[k]!,
				nb = A[k]! - A[k1]!;
			if (area < 0) {
				na = -na;
				nb = -nb;
			}
			edges.push(na, nb, na * A[k]! + nb * B[k]!);
		}
		for (let ia = ia0; ia <= ia1; ia++)
			for (let ib = ib0; ib <= ib1; ib++) {
				const a0 = ia * CELL - e,
					a1 = (ia + 1) * CELL + e,
					b0 = ib * CELL - e,
					b1 = (ib + 1) * CELL + e;
				// Separated by an edge's line: the square's nearest corner outside it.
				let apart = false;
				for (let k = 0; k < 9 && Math.abs(area) > 1e-12; k += 3) {
					const na = edges[k]!,
						nb = edges[k + 1]!;
					const m = na * (na > 0 ? a0 : a1) + nb * (nb > 0 ? b0 : b1);
					if (m > edges[k + 2]! + 1e-9) {
						apart = true;
						break;
					}
				}
				if (apart) continue;
				const ca0 = Math.max(a0, aLo),
					ca1 = Math.min(a1, aHi),
					cb0 = Math.max(b0, bLo),
					cb1 = Math.min(b1, bHi);
				let lo = Infinity,
					hi = -Infinity;
				for (const [pa, pb] of [
					[ca0, cb0],
					[ca1, cb0],
					[ca0, cb1],
					[ca1, cb1]
				] as const) {
					const v = p0 + qa * pa + qb * pb;
					lo = Math.min(lo, v);
					hi = Math.max(hi, v);
				}
				lo = Math.max(lo, dLo) - e;
				hi = Math.min(hi, dHi) + e;
				const id0 = Math.max(0, Math.floor(lo / CELL)),
					id1 = Math.min(n[d]! - 1, Math.floor(hi / CELL));
				const base = ia * stride[a]! + ib * stride[b]!;
				for (let id = id0; id <= id1; id++) out[base + id * stride[d]!] = 1;
			}
	}
	return out;
}

/** The air: what a flood from the grid's sides and top reaches through untouched cells (6-connected). */
function airOf(solid: Uint8Array, g: Grid): Uint8Array {
	const air = new Uint8Array(solid.length);
	const queue = new Int32Array(solid.length);
	let head = 0,
		tail = 0;
	const push = (c: number) => {
		if (solid[c] || air[c]) return;
		air[c] = 1;
		queue[tail++] = c;
	};
	const idx = (i: number, j: number, k: number) => (j * g.nz + k) * g.nx + i;
	for (let j = 0; j < g.ny; j++)
		for (let k = 0; k < g.nz; k++)
			for (let i = 0; i < g.nx; i++)
				if (i === 0 || k === 0 || i === g.nx - 1 || k === g.nz - 1 || j === g.ny - 1)
					push(idx(i, j, k));
	const sx = 1,
		sz = g.nx,
		sy = g.nx * g.nz;
	while (head < tail) {
		const c = queue[head++]!;
		const i = c % g.nx,
			k = Math.floor(c / g.nx) % g.nz,
			j = Math.floor(c / sy);
		if (i > 0) push(c - sx);
		if (i < g.nx - 1) push(c + sx);
		if (k > 0) push(c - sz);
		if (k < g.nz - 1) push(c + sz);
		if (j > 0) push(c - sy);
		if (j < g.ny - 1) push(c + sy);
	}
	return air;
}

interface Plane {
	/** y = a x + b z + c. */
	readonly a: number;
	readonly b: number;
	readonly c: number;
	x0: number;
	x1: number;
	z0: number;
	z1: number;
	area: number;
}

/** The model's ramps: planes of upward-facing triangles of a ramp's grade, along x or z. */
function rampsOf(t: Triangles): Plane[] {
	const planes: Plane[] = [];
	for (let i = 0; i < t.length; i += 9) {
		const ux = t[i + 3]! - t[i]!,
			uy = t[i + 4]! - t[i + 1]!,
			uz = t[i + 5]! - t[i + 2]!;
		const vx = t[i + 6]! - t[i]!,
			vy = t[i + 7]! - t[i + 1]!,
			vz = t[i + 8]! - t[i + 2]!;
		let nx = uy * vz - uz * vy,
			ny = uz * vx - ux * vz,
			nz = ux * vy - uy * vx;
		const len = Math.hypot(nx, ny, nz);
		if (len < 1e-9) continue;
		// Facing up (the model's winding may be either way: a ramp's top is the upper of its faces, sorted below).
		if (ny < 0) {
			nx = -nx;
			ny = -ny;
			nz = -nz;
		}
		const a = -nx / ny,
			b = -nz / ny;
		const grade = Math.hypot(a, b);
		if (grade < RAMP.minGrade || grade > RAMP.maxGrade) continue;
		// Along an axis: its other slope under a hundredth of its grade.
		if (Math.min(Math.abs(a), Math.abs(b)) > grade * 0.01) continue;
		const c = t[i + 1]! - a * t[i]! - b * t[i + 2]!;
		const xs = [t[i]!, t[i + 3]!, t[i + 6]!],
			zs = [t[i + 2]!, t[i + 5]!, t[i + 8]!];
		const area = len / 2;
		const same = planes.find(
			(p) => Math.abs(p.a - a) < 1e-3 && Math.abs(p.b - b) < 1e-3 && Math.abs(p.c - c) < 0.02
		);
		if (same) {
			same.x0 = Math.min(same.x0, ...xs);
			same.x1 = Math.max(same.x1, ...xs);
			same.z0 = Math.min(same.z0, ...zs);
			same.z1 = Math.max(same.z1, ...zs);
			same.area += area;
		} else
			planes.push({
				a,
				b,
				c,
				x0: Math.min(...xs),
				x1: Math.max(...xs),
				z0: Math.min(...zs),
				z1: Math.max(...zs),
				area
			});
	}
	// Big enough to walk, and its plan mostly covered (no sliver of a roof's pitch).
	const ramps = planes.filter(
		(p) =>
			p.x1 - p.x0 >= RAMP.minSide &&
			p.z1 - p.z0 >= RAMP.minSide &&
			p.area >= 0.8 * (p.x1 - p.x0) * (p.z1 - p.z0) * Math.hypot(1, p.a, p.b)
	);
	// A slab's underside parallel to its top, under it on the same plan: the top alone is the ramp.
	return ramps.filter(
		(p) =>
			!ramps.some(
				(q) =>
					q !== p &&
					Math.abs(q.a - p.a) < 1e-3 &&
					Math.abs(q.b - p.b) < 1e-3 &&
					q.c > p.c &&
					q.c - p.c < 1 &&
					q.x0 < p.x1 &&
					p.x0 < q.x1 &&
					q.z0 < p.z1 &&
					p.z0 < q.z1
			)
	);
}

/**
 * A ramp laid as wedges (#1406's shape, baked): runs of at most RAMP.piece
 * along its slope, each one's top on the ramp's plane and its underside level
 * where the solid under its low end stops (a slab's depth over a storey's
 * headroom; on a pitched gable, the beam it stands on). Each piece's voxels,
 * from its underside to a cell over its top, are taken out of `solid`.
 */
function layRamp(p: Plane, solid: Uint8Array, g: Grid): BakedBox[] {
	const alongX = Math.abs(p.a) > Math.abs(p.b);
	const k = alongX ? p.a : p.b;
	const at = (x: number, z: number) => p.a * x + p.b * z + p.c;
	const mx = (p.x0 + p.x1) / 2,
		mz = (p.z0 + p.z1) / 2;
	/** Where the solid stops under the plane at (x, z): from a cell under its top, down. */
	const bottomAt = (x: number, z: number) => {
		const i = Math.floor((x - g.x0) / CELL),
			kk = Math.floor((z - g.z0) / CELL);
		let j = Math.floor((at(x, z) - CELL - g.y0) / CELL);
		while (j >= 0 && solid[(j * g.nz + kk) * g.nx + i]) j--;
		return g.y0 + (j + 1) * CELL;
	};
	// Low toward the end its plane falls to.
	const side = alongX ? (k > 0 ? 'x0' : 'x1') : k > 0 ? 'z0' : 'z1';
	const lo0 = alongX ? p.x0 : p.z0,
		lo1 = alongX ? p.x1 : p.z1;
	const n = Math.max(1, Math.ceil((lo1 - lo0) / RAMP.piece));
	const pieces: BakedBox[] = [];
	for (let s = 0; s < n; s++) {
		const u0 = mm(lo0 + ((lo1 - lo0) * s) / n),
			u1 = mm(lo0 + ((lo1 - lo0) * (s + 1)) / n);
		const y0 = alongX ? at(u0, mz) : at(mx, u0),
			y1 = alongX ? at(u1, mz) : at(mx, u1);
		const hi = mm(Math.max(y0, y1)),
			lo = mm(Math.min(y0, y1));
		// Its low end, a cell in.
		const ul = (k > 0 ? u0 : u1) + (k > 0 ? CELL : -CELL);
		const under = alongX ? bottomAt(ul, mz) : bottomAt(mx, ul);
		pieces.push({
			x0: alongX ? u0 : mm(p.x0),
			x1: alongX ? u1 : mm(p.x1),
			z0: alongX ? mm(p.z0) : u0,
			z1: alongX ? mm(p.z1) : u1,
			y0: Math.max(0, mm(Math.min(lo - RAMP.minDepth, under))),
			y1: hi,
			slope: { side, drop: mm(hi - lo) }
		});
	}
	// Its slab's depth, under its middle (no more than RAMP.maxDepth: a gable is no slab).
	const depth = Math.min(RAMP.maxDepth, Math.max(RAMP.minDepth, at(mx, mz) - bottomAt(mx, mz)));
	// Each piece's voxels away: the cells whose middles lie over it, from its underside to a cell over
	// its top; and in the cells beside it across the slope, its slab's side faces' (no deeper than its
	// slab, so a rail beside it stays).
	for (const q of pieces) {
		const i0 = Math.max(0, Math.ceil((q.x0 - g.x0) / CELL - 0.5)),
			i1 = Math.min(g.nx - 1, Math.floor((q.x1 - g.x0) / CELL - 0.5));
		const k0 = Math.max(0, Math.ceil((q.z0 - g.z0) / CELL - 0.5)),
			k1 = Math.min(g.nz - 1, Math.floor((q.z1 - g.z0) / CELL - 0.5));
		const side = (ii: number, kk: number) => {
			const top = at(g.x0 + (ii + 0.5) * CELL, g.z0 + (kk + 0.5) * CELL);
			const ja = Math.max(0, Math.ceil((top - depth - CELL / 2 - g.y0) / CELL - 0.5)),
				jb = Math.min(g.ny - 1, Math.floor((top + CELL - g.y0) / CELL - 0.5));
			for (let jj = ja; jj <= jb; jj++) solid[(jj * g.nz + kk) * g.nx + ii] = 0;
		};
		if (alongX)
			for (let ii = i0; ii <= i1; ii++) {
				if (k0 > 0) side(ii, k0 - 1);
				if (k1 < g.nz - 1) side(ii, k1 + 1);
			}
		else
			for (let kk = k0; kk <= k1; kk++) {
				if (i0 > 0) side(i0 - 1, kk);
				if (i1 < g.nx - 1) side(i1 + 1, kk);
			}
		const ja = Math.max(0, Math.round((q.y0 - g.y0) / CELL));
		for (let kk = k0; kk <= k1; kk++)
			for (let ii = i0; ii <= i1; ii++) {
				const top = at(g.x0 + (ii + 0.5) * CELL, g.z0 + (kk + 0.5) * CELL);
				const jb = Math.min(g.ny - 1, Math.floor((top + CELL - g.y0) / CELL - 0.5));
				for (let jj = ja; jj <= jb; jj++) solid[(jj * g.nz + kk) * g.nx + ii] = 0;
			}
	}
	return pieces;
}

/**
 * Up to `max` rectangles of solid cells covering `solid` (one band's plan, nx by
 * nz), each the maximal rectangle covering the most cells the ones before it
 * left, stopping when the next would cover fewer than `least` cells. They may
 * overlap. In cells: [i0, i1) x [k0, k1).
 */
function cover(solid: Uint8Array, nx: number, nz: number, least: number, max: number): number[][] {
	const covered = new Uint8Array(solid.length);
	const out: number[][] = [];
	const W = nx + 1;
	const sum = new Int32Array(W * (nz + 1));
	const h = new Int32Array(nx + 1);
	const stack: number[] = [];
	for (let n = 0; n < max; n++) {
		for (let k = 0; k < nz; k++)
			for (let i = 0; i < nx; i++) {
				const v = solid[k * nx + i]! & (1 - covered[k * nx + i]!);
				sum[(k + 1) * W + i + 1] =
					v + sum[k * W + i + 1]! + sum[(k + 1) * W + i]! - sum[k * W + i]!;
			}
		const gain = (i0: number, i1: number, k0: number, k1: number) =>
			sum[k1 * W + i1]! - sum[k0 * W + i1]! - sum[k1 * W + i0]! + sum[k0 * W + i0]!;
		let best = { gain: 0, i0: 0, i1: 0, k0: 0, k1: 0 };
		h.fill(0);
		for (let k = 0; k < nz; k++) {
			for (let i = 0; i < nx; i++) h[i] = solid[k * nx + i] ? h[i]! + 1 : 0;
			stack.length = 0;
			for (let i = 0; i <= nx; i++) {
				const hi = i < nx ? h[i]! : 0;
				while (stack.length && h[stack.at(-1)!]! >= hi) {
					const tall = h[stack.pop()!]!;
					if (!tall) continue;
					const l = stack.length ? stack.at(-1)! + 1 : 0;
					const v = gain(l, i, k + 1 - tall, k + 1);
					if (v > best.gain) best = { gain: v, i0: l, i1: i, k0: k + 1 - tall, k1: k + 1 };
				}
				stack.push(i);
			}
		}
		if (best.gain < least) break;
		for (let k = best.k0; k < best.k1; k++)
			for (let i = best.i0; i < best.i1; i++) covered[k * nx + i] = 1;
		out.push([best.i0, best.i1, best.k0, best.k1]);
	}
	return out;
}

/**
 * One layer's plan with its shallow notches filled: in each 4-connected piece's
 * bounding rectangle, the air from each side of it in to the piece's first solid
 * cell, where that is no more than BANDS.notch cells: a window's or a doorway's
 * reveal, a pilaster's bay. Deeper air (a ramp's opening, a portico) is kept.
 */
function filled(plan: Uint8Array, nx: number, nz: number): Uint8Array {
	const out = Uint8Array.from(plan);
	const seen = new Uint8Array(plan.length);
	const queue = new Int32Array(plan.length);
	const D = BANDS.notch;
	for (let s = 0; s < plan.length; s++) {
		if (!plan[s] || seen[s]) continue;
		let head = 0,
			tail = 0;
		queue[tail++] = s;
		seen[s] = 1;
		let i0 = nx,
			i1 = -1,
			k0 = nz,
			k1 = -1;
		while (head < tail) {
			const c = queue[head++]!;
			const i = c % nx,
				k = (c - i) / nx;
			i0 = Math.min(i0, i);
			i1 = Math.max(i1, i);
			k0 = Math.min(k0, k);
			k1 = Math.max(k1, k);
			for (const n of [
				i > 0 ? c - 1 : -1,
				i < nx - 1 ? c + 1 : -1,
				k > 0 ? c - nx : -1,
				k < nz - 1 ? c + nx : -1
			])
				if (n >= 0 && plan[n] && !seen[n]) {
					seen[n] = 1;
					queue[tail++] = n;
				}
		}
		// Each row of the rectangle from either end, each column from either end.
		for (let k = k0; k <= k1; k++) {
			let a = i0;
			while (a <= i1 && !plan[k * nx + a]) a++;
			if (a <= i1 && a - i0 <= D) for (let i = i0; i < a; i++) out[k * nx + i] = 1;
			let b = i1;
			while (b >= i0 && !plan[k * nx + b]) b--;
			if (b >= i0 && i1 - b <= D) for (let i = b + 1; i <= i1; i++) out[k * nx + i] = 1;
		}
		for (let i = i0; i <= i1; i++) {
			let a = k0;
			while (a <= k1 && !plan[a * nx + i]) a++;
			if (a <= k1 && a - k0 <= D) for (let k = k0; k < a; k++) out[k * nx + i] = 1;
			let b = k1;
			while (b >= k0 && !plan[b * nx + i]) b--;
			if (b >= k0 && k1 - b <= D) for (let k = b + 1; k <= k1; k++) out[k * nx + i] = 1;
		}
	}
	return out;
}

/**
 * The solid in boxes, in cells ([i0, i1, j0, j1, k0, k1]): cut into bands where
 * its plan changes (`BANDS`), each band's plan the cells solid through most of
 * it, covered by rectangles (`cover`); then two boxes merged wherever one sits
 * on the other with the same plan, or beside it with the same extent.
 */
function boxCells(voxels: Uint8Array, g: Grid): { boxes: number[][]; solid: Uint8Array } {
	const layer = g.nx * g.nz;
	// Each layer's shallow notches filled first, so a row of windows is no band of its own.
	const solid = new Uint8Array(voxels.length);
	for (let j = 0; j < g.ny; j++)
		solid.set(filled(voxels.subarray(j * layer, (j + 1) * layer), g.nx, g.nz), j * layer);
	const count = (j: number) => {
		let n = 0;
		for (let c = j * layer; c < (j + 1) * layer; c++) n += solid[c]!;
		return n;
	};
	const changed = (j: number) => {
		let n = 0;
		for (let c = 0; c < layer; c++) n += solid[j * layer + c]! ^ solid[(j - 1) * layer + c]!;
		return n;
	};
	// Where the plan changes by more than BANDS.change of it (and BANDS.cells at least), a band ends.
	const cuts = [0];
	for (let j = 1; j < g.ny; j++) {
		const d = changed(j);
		if (d > Math.max(BANDS.cells, BANDS.change * Math.max(count(j), count(j - 1)))) cuts.push(j);
	}
	cuts.push(g.ny);
	const out: number[][] = [];
	const plan = new Uint8Array(layer);
	for (let b = 0; b < cuts.length - 1; b++) {
		const j0 = cuts[b]!,
			j1 = cuts[b + 1]!;
		plan.fill(0);
		let any = 0;
		for (let c = 0; c < layer; c++) {
			let n = 0;
			for (let j = j0; j < j1; j++) n += solid[j * layer + c]!;
			if (2 * n >= j1 - j0) {
				plan[c] = 1;
				any++;
			}
		}
		if (!any) continue;
		for (const [i0, i1, k0, k1] of cover(plan, g.nx, g.nz, BANDS.least, BANDS.max))
			out.push([i0!, i1!, j0, j1, k0!, k1!]);
	}
	// Merge two boxes that touch or overlap into the box round both, where that is
	// solid but for BANDS.slack of it (the same plan a cell either way; a box inside
	// another), until none do.
	const airIn = (r: number[]) => {
		let air = 0;
		for (let j = r[2]!; j < r[3]!; j++)
			for (let k = r[4]!; k < r[5]!; k++)
				for (let i = r[0]!; i < r[1]!; i++) if (!solid[j * layer + k * g.nx + i]) air++;
		return air;
	};
	const volume = (r: number[]) => (r[1]! - r[0]!) * (r[3]! - r[2]!) * (r[5]! - r[4]!);
	/** A layer a cell deep over a box's largest face, in cells. */
	const sliver = (r: number[]) => {
		const [a, b, c] = [r[1]! - r[0]!, r[3]! - r[2]!, r[5]! - r[4]!];
		return Math.max(a * b, b * c, a * c);
	};
	for (let merged = true; merged;) {
		merged = false;
		for (let a = 0; a < out.length; a++)
			for (let b = out.length - 1; b > a; b--) {
				const p = out[a]!,
					q = out[b]!;
				// Touching or overlapping on every axis, and a cell or less apart on all but one.
				let off = 0,
					ok = true;
				for (const ax of [0, 2, 4]) {
					if (p[ax + 1]! < q[ax]! || q[ax + 1]! < p[ax]!) ok = false;
					if (Math.abs(p[ax]! - q[ax]!) > 1 || Math.abs(p[ax + 1]! - q[ax + 1]!) > 1) off++;
				}
				const inside =
					[0, 2, 4].every((ax) => q[ax]! >= p[ax]! && q[ax + 1]! <= p[ax + 1]!) ||
					[0, 2, 4].every((ax) => p[ax]! >= q[ax]! && p[ax + 1]! <= q[ax + 1]!);
				if (!ok || (off > 1 && !inside)) continue;
				const u = [0, 1, 2, 3, 4, 5].map((v) =>
					v % 2 ? Math.max(p[v]!, q[v]!) : Math.min(p[v]!, q[v]!)
				);
				if (!inside && airIn(u) > Math.min(BANDS.slack * volume(u), sliver(u))) continue;
				out[a] = u;
				out.splice(b, 1);
				merged = true;
			}
	}
	// A box the others cover all but a skin of (its own cells all a cell deep against one face) goes: no wall.
	const covers = new Uint8Array(solid.length);
	const each = (r: number[], f: (c: number) => void) => {
		for (let j = r[2]!; j < r[3]!; j++)
			for (let k = r[4]!; k < r[5]!; k++)
				for (let i = r[0]!; i < r[1]!; i++) f(j * layer + k * g.nx + i);
	};
	for (const r of out) each(r, (c) => (covers[c] = Math.min(255, covers[c]! + 1)));
	for (const r of [...out].sort((p, q) => volume(p) - volume(q))) {
		let own = 0;
		// How many of its own cells lie in the layer against each of its six faces.
		const against = [0, 0, 0, 0, 0, 0];
		for (let j = r[2]!; j < r[3]!; j++)
			for (let k = r[4]!; k < r[5]!; k++)
				for (let i = r[0]!; i < r[1]!; i++) {
					if (covers[j * layer + k * g.nx + i] !== 1) continue;
					own++;
					if (i === r[0]) against[0]!++;
					if (i === r[1]! - 1) against[1]!++;
					if (j === r[2]) against[2]!++;
					if (j === r[3]! - 1) against[3]!++;
					if (k === r[4]) against[4]!++;
					if (k === r[5]! - 1) against[5]!++;
				}
		// Against one face only, the box at least two cells deep across it: the rest of it lies in others.
		const skin = against.some((n, f) => n === own && r[(f >> 1) * 2 + 1]! - r[(f >> 1) * 2]! > 1);
		// A sheet a cell thin the others cover the most of: what is left of it is a seam.
		const thin = [0, 2, 4].some((a) => r[a + 1]! - r[a]! === 1) && 2 * own < volume(r);
		if (own >= BANDS.least && !skin && !thin) continue;
		each(r, (c) => (covers[c] = covers[c]! - 1));
		out.splice(out.indexOf(r), 1);
	}
	return { boxes: out, solid };
}

/**
 * The model's own axis-aligned faces, by axis: each a plane's coordinate and
 * its extent on the other two axes, for snapping a box's face onto it.
 */
interface Face {
	readonly at: number;
	/** Which way it faces along its axis: +1 toward the axis's high end (a floor's top), -1 the low (a slab's underside). */
	readonly dir: 1 | -1;
	readonly u0: number;
	readonly u1: number;
	readonly v0: number;
	readonly v1: number;
}

function facesOf(t: Triangles): Face[][] {
	const out: Face[][] = [[], [], []];
	for (let i = 0; i < t.length; i += 9) {
		const ux = t[i + 3]! - t[i]!,
			uy = t[i + 4]! - t[i + 1]!,
			uz = t[i + 5]! - t[i + 2]!;
		const vx = t[i + 6]! - t[i]!,
			vy = t[i + 7]! - t[i + 1]!,
			vz = t[i + 8]! - t[i + 2]!;
		const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
		const len = Math.hypot(n[0]!, n[1]!, n[2]!);
		if (len < 1e-9) continue;
		for (const ax of [0, 1, 2]) {
			if (Math.abs(n[ax]!) < 0.999 * len) continue;
			const [a, b] = [0, 1, 2].filter((v) => v !== ax) as [number, number];
			const as = [t[i + a]!, t[i + 3 + a]!, t[i + 6 + a]!],
				bs = [t[i + b]!, t[i + 3 + b]!, t[i + 6 + b]!];
			out[ax]!.push({
				at: (t[i + ax]! + t[i + 3 + ax]! + t[i + 6 + ax]!) / 3,
				dir: n[ax]! > 0 ? 1 : -1,
				u0: Math.min(...as),
				u1: Math.max(...as),
				v0: Math.min(...bs),
				v1: Math.max(...bs)
			});
		}
	}
	return out;
}

/** A box in cells to metres, each face onto the model's face in its outermost cell, if one lies there. */
function snapped(c: number[], g: Grid, faces: Face[][], solid: Uint8Array): BakedBox | null {
	const o = [g.x0, g.y0, g.z0];
	const n = [g.nx, g.ny, g.nz];
	// Whether the layer of cells just past a face (at cell index `at` on axis `ax`) is a tenth air or more: an exposed face.
	const open = (ax: number, at: number) => {
		if (at < 0 || at >= n[ax]!) return true;
		const r = [0, 1, 2].map((v) => (v === ax ? [at, at + 1] : [c[v * 2]!, c[v * 2 + 1]!]));
		let air = 0,
			all = 0;
		for (let j = r[1]![0]!; j < r[1]![1]!; j++)
			for (let k = r[2]![0]!; k < r[2]![1]!; k++)
				for (let i = r[0]![0]!; i < r[0]![1]!; i++) {
					all++;
					if (!solid[(j * g.nz + k) * g.nx + i]) air++;
				}
		return 10 * air >= all;
	};
	const lo = [0, 1, 2].map((ax) => o[ax]! + c[ax * 2]! * CELL);
	const hi = [0, 1, 2].map((ax) => o[ax]! + c[ax * 2 + 1]! * CELL);
	const out = [...lo, ...hi];
	for (const ax of [0, 1, 2]) {
		const [a, b] = [0, 1, 2].filter((v) => v !== ax) as [number, number];
		const face = (hi[a]! - lo[a]!) * (hi[b]! - lo[b]!);
		/**
		 * The model's plane its face lies on, from `near` (its outermost cell's
		 * side) to SNAP.reach in: of the planes there covering at least SNAP.share
		 * of the face, the outermost; else none.
		 */
		const plane = (near: number, inward: 1 | -1): number | null => {
			const cover = new Map<number, number>();
			for (const f of faces[ax]!) {
				// A box's high face onto a face looking up its axis (a floor's top), its low face onto one looking down.
				if (f.dir === inward) continue;
				const d = (f.at - near) * inward;
				if (d < -CELL / 2 || d > SNAP.reach) continue;
				const w = Math.min(f.u1, hi[a]!) - Math.max(f.u0, lo[a]!),
					h = Math.min(f.v1, hi[b]!) - Math.max(f.v0, lo[b]!);
				if (w <= 0 || h <= 0) continue;
				const k = Math.round(f.at * 1000);
				// A triangle covers about half its bounding rectangle.
				cover.set(k, (cover.get(k) ?? 0) + (w * h) / 2);
			}
			const ok = [...cover].filter(([, v]) => v >= SNAP.share * face).map(([k]) => k / 1000);
			if (!ok.length) return null;
			return inward > 0 ? Math.min(...ok) : Math.max(...ok);
		};
		/** Whether a plane at `p` covers half the face or more: a surface the whole box sits on. */
		const whole = (p: number) => {
			let v = 0;
			for (const f of faces[ax]!) {
				if (Math.abs(f.at - p) > 5e-4) continue;
				const w = Math.min(f.u1, hi[a]!) - Math.max(f.u0, lo[a]!),
					h = Math.min(f.v1, hi[b]!) - Math.max(f.v0, lo[b]!);
				if (w > 0 && h > 0) v += (w * h) / 2;
			}
			return v >= face / 2;
		};
		// An exposed face on no plane of the model's (a curve, a slant) to its outermost cell's middle:
		// the model's surface lies somewhere in that cell, so no more than half a cell off.
		const thick = hi[ax]! - lo[ax]! > CELL * 1.5;
		if (open(ax, c[ax * 2]! - 1)) {
			const low = plane(lo[ax]!, 1);
			// The model's face at or past its other side: it is only the cell a surface on a cell's
			// side spills into (a deck's top exactly on one), no solid.
			if (low !== null && low >= hi[ax]! - 1e-3) {
				if (whole(low)) return null;
			} else if (low !== null) out[ax] = low;
			else if (thick) out[ax] = lo[ax]! + CELL / 2;
		}
		if (open(ax, c[ax * 2 + 1]!)) {
			const high = plane(hi[ax]!, -1);
			if (high !== null && high <= out[ax]! + 1e-3) {
				if (whole(high)) return null;
			} else if (high !== null) out[ax + 3] = high;
			else if (thick) out[ax + 3] = hi[ax]! - CELL / 2;
		}
	}
	return {
		x0: mm(out[0]!),
		y0: mm(out[1]!),
		z0: mm(out[2]!),
		x1: mm(out[3]!),
		y1: mm(out[4]!),
		z1: mm(out[5]!)
	};
}

/**
 * A sealed room made solid: every cell in it, and the air round it out to its
 * walls' skins (as far as SEAL_GROW past it), so its walls and its inside are
 * one solid, not a skin round a gap.
 */
function seal(solid: Uint8Array, g: Grid, room: NonNullable<BakeOptions['sealed']>[number]) {
	const { min, max } = room;
	const range = (a: number, lo: number, hi: number, n: number) =>
		[
			Math.max(0, Math.floor((lo - [g.x0, g.y0, g.z0][a]!) / CELL)),
			Math.min(n - 1, Math.floor((hi - [g.x0, g.y0, g.z0][a]!) / CELL))
		] as const;
	const [i0, i1] = range(0, min[0] - SEAL_GROW, max[0] + SEAL_GROW, g.nx);
	const [j0, j1] = range(1, min[1] - SEAL_GROW, max[1] + SEAL_GROW, g.ny);
	const [k0, k1] = range(2, min[2] - SEAL_GROW, max[2] + SEAL_GROW, g.nz);
	const queue: number[] = [];
	for (let j = j0; j <= j1; j++)
		for (let k = k0; k <= k1; k++)
			for (let i = i0; i <= i1; i++) {
				const x = g.x0 + (i + 0.5) * CELL,
					y = g.y0 + (j + 0.5) * CELL,
					z = g.z0 + (k + 0.5) * CELL;
				if (x > min[0] && x < max[0] && y > min[1] && y < max[1] && z > min[2] && z < max[2]) {
					const c = (j * g.nz + k) * g.nx + i;
					if (!solid[c]) queue.push(c);
					solid[c] = 1;
				}
			}
	for (let h = 0; h < queue.length; h++) {
		const c = queue[h]!;
		const i = c % g.nx,
			k = Math.floor(c / g.nx) % g.nz,
			j = Math.floor(c / (g.nx * g.nz));
		for (const [di, dj, dk] of [
			[1, 0, 0],
			[-1, 0, 0],
			[0, 1, 0],
			[0, -1, 0],
			[0, 0, 1],
			[0, 0, -1]
		] as const) {
			const ni = i + di,
				nj = j + dj,
				nk = k + dk;
			if (ni < i0 || ni > i1 || nj < j0 || nj > j1 || nk < k0 || nk > k1) continue;
			const n = (nj * g.nz + nk) * g.nx + ni;
			if (solid[n]) continue;
			solid[n] = 1;
			queue.push(n);
		}
	}
}

/** How far past a sealed room its fill may run to meet its walls (m). */
export const SEAL_GROW = 0.3;

/**
 * The slots under boxes closed: a box whose underside is less than a cell over
 * another's top, over half its plan, comes down onto it. No one passes through
 * a slot that thin; it is what a surface lying on a cell's side leaves (a step
 * a cell short of the one under it).
 */
function closed(boxes: BakedBox[]): BakedBox[] {
	const area = (q: BakedBox) => (q.x1 - q.x0) * (q.z1 - q.z0);
	return boxes.map((q) => {
		let floor = -Infinity;
		for (const r of boxes) {
			if (r === q || r.slope || r.y1 >= q.y0 || r.y1 < q.y0 - CELL * 1.2) continue;
			const w = Math.min(q.x1, r.x1) - Math.max(q.x0, r.x0),
				d = Math.min(q.z1, r.z1) - Math.max(q.z0, r.z0);
			if (w > 0 && d > 0 && w * d >= area(q) / 2) floor = Math.max(floor, r.y1);
		}
		return floor > -Infinity ? { ...q, y0: floor } : q;
	});
}

/** The triangles but those whose middle lies in one of `boxes`. */
function left(t: Triangles, boxes: NonNullable<BakeOptions['leave']>): Triangles {
	if (!boxes.length) return t;
	const out: number[] = [];
	for (let i = 0; i < t.length; i += 9) {
		const m = [0, 1, 2].map((a) => (t[i + a]! + t[i + 3 + a]! + t[i + 6 + a]!) / 3);
		if (boxes.some((b) => m.every((v, a) => v > b.min[a]! && v < b.max[a]!))) continue;
		for (let k = 0; k < 9; k++) out.push(t[i + k]!);
	}
	return new Float32Array(out);
}

/** The model's collision: its boxes, bottom to top, its ramps' wedges among them. */
export function bakeCollision(model: Triangles, options: BakeOptions = {}): BakedBox[] {
	const t = left(model, options.leave ?? []);
	const g = gridOf(t);
	const skin = rasterise(t, g);
	const air = airOf(skin, g);
	const solid = new Uint8Array(skin.length);
	for (let c = 0; c < solid.length; c++) solid[c] = air[c] ? 0 : 1;
	// The ground under it is no part of it.
	for (let j = 0; j < g.ny; j++)
		if (g.y0 + (j + 1) * CELL <= 1e-6) solid.fill(0, j * g.nx * g.nz, (j + 1) * g.nx * g.nz);
	for (const room of options.sealed ?? []) seal(solid, g, room);
	const wedges = rampsOf(t).flatMap((p) => layRamp(p, solid, g));
	const faces = facesOf(t);
	const cells = boxCells(solid, g);
	const boxes = cells.boxes
		.map((c) => snapped(c, g, faces, cells.solid))
		.filter((q): q is BakedBox => q !== null);
	return closed([...boxes, ...wedges]).sort((p, q) => p.y0 - q.y0 || p.z0 - q.z0 || p.x0 - q.x0);
}
