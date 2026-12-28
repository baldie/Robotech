import { SKIN, type Floor, type Interior, type XZ } from './interior';
import { isShell, itemSize } from './kits';
import { siteOf } from './office';
import type { Placement } from './dressing';

/**
 * A floor as a pilot on foot can cross it (#317, #996): shared by the office
 * tests (every doorway still reaches the stair) and the footbridge doors'
 * (every door up a storey reaches it).
 */

/** Things a pilot walks round: what stands on the floor and is not flat. */
export function obstacle(p: Placement, floor: Floor): boolean {
	if (isShell(p.item)) return false;
	const [, h] = itemSize(p.item);
	return p.y - floor.y < 0.3 && h > 0.1;
}

/**
 * The floor as a 0.25 m grid a 0.6 m-wide pilot can stand on: inside the outer
 * walls, clear of every wall, column, and footprint of what stands there.
 */
export function walkable(inside: Interior, k: number, placements: readonly Placement[]) {
	const floor = inside.floors[k]!;
	const CELL = 0.25,
		R = 0.3;
	const xs = floor.outline.map((p) => p[0]),
		zs = floor.outline.map((p) => p[1]);
	const x0 = Math.min(...xs),
		z0 = Math.min(...zs);
	const nx = Math.ceil((Math.max(...xs) - x0) / CELL),
		nz = Math.ceil((Math.max(...zs) - z0) / CELL);
	const free = new Uint8Array(nx * nz).fill(1);
	const centre = (i: number, j: number): XZ => [x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL];
	const block = (hit: (p: XZ) => boolean, bx0: number, bx1: number, bz0: number, bz1: number) => {
		const i0 = Math.max(0, Math.floor((bx0 - x0) / CELL)),
			i1 = Math.min(nx - 1, Math.ceil((bx1 - x0) / CELL));
		const j0 = Math.max(0, Math.floor((bz0 - z0) / CELL)),
			j1 = Math.min(nz - 1, Math.ceil((bz1 - z0) / CELL));
		for (let i = i0; i <= i1; i++)
			for (let j = j0; j <= j1; j++) if (hit(centre(i, j))) free[i + j * nx] = 0;
	};
	const segDist = (p: XZ, a: XZ, b: XZ) => {
		const d: XZ = [b[0] - a[0], b[1] - a[1]];
		const l2 = d[0] * d[0] + d[1] * d[1];
		const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2)) : 0;
		return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t);
	};
	const site = siteOf(inside, floor);
	// Outside the inner face of the outer walls. Each wall's inward normal once,
	// not once a cell (#472).
	const mid: XZ = [
		floor.outline.reduce((s, q) => s + q[0], 0) / floor.outline.length,
		floor.outline.reduce((s, q) => s + q[1], 0) / floor.outline.length
	];
	const outer = site.walls
		.filter((w) => w.kind === 'outer')
		.map((w) => {
			const d: XZ = [w.b[0] - w.a[0], w.b[1] - w.a[1]];
			const l = Math.hypot(d[0], d[1]);
			const n: XZ = [-d[1] / l, d[0] / l];
			const side = Math.sign((mid[0] - w.a[0]) * n[0] + (mid[1] - w.a[1]) * n[1]);
			return { a: w.a, n, side };
		});
	for (let i = 0; i < nx; i++)
		for (let j = 0; j < nz; j++) {
			const p = centre(i, j);
			const inner = outer.every(
				({ a, n, side }) => ((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]) * side > SKIN / 2 + R
			);
			if (!inner) free[i + j * nx] = 0;
		}
	for (const w of site.walls) {
		if (w.kind === 'outer') continue;
		const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
		const u: XZ = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
		const pieces: [number, number][] = [];
		let m = 0;
		for (const g of [...w.gaps].sort((p, q) => p.from - q.from)) {
			pieces.push([m, g.from]);
			m = g.to;
		}
		pieces.push([m, l]);
		for (const [s0, s1] of pieces) {
			if (s1 <= s0) continue;
			const a: XZ = [w.a[0] + u[0] * s0, w.a[1] + u[1] * s0];
			const b: XZ = [w.a[0] + u[0] * s1, w.a[1] + u[1] * s1];
			const r = w.thickness / 2 + R;
			block(
				(p) => segDist(p, a, b) < r,
				Math.min(a[0], b[0]) - r,
				Math.max(a[0], b[0]) + r,
				Math.min(a[1], b[1]) - r,
				Math.max(a[1], b[1]) + r
			);
		}
	}
	for (const [cx, cz] of floor.columns)
		block(
			(p) => Math.abs(p[0] - cx) < 0.3 + R && Math.abs(p[1] - cz) < 0.3 + R,
			cx - 1,
			cx + 1,
			cz - 1,
			cz + 1
		);
	// A home's one flight (#2912) is a hole upstairs, floored over its foot.
	const c = (floor.rooms && floor.floorHole) || inside.stair.core;
	block(() => true, c.x0 + 0.3, c.x1 - 0.3, c.z0 + 0.3, c.z1 - 0.3);
	for (const p of placements) {
		if (!obstacle(p, floor)) continue;
		const [w, , d] = itemSize(p.item);
		// The pack's pivots are near their footprints' middles: a circle round it.
		const r = Math.min(w, d) / 2 + R - 0.05;
		block((q) => Math.hypot(q[0] - p.x, q[1] - p.z) < r, p.x - r, p.x + r, p.z - r, p.z + r);
	}
	const cellOf = (p: XZ) => {
		const i = Math.floor((p[0] - x0) / CELL),
			j = Math.floor((p[1] - z0) / CELL);
		return i >= 0 && j >= 0 && i < nx && j < nz ? i + j * nx : -1;
	};
	/** The free cell nearest a point, within a metre: a door's middle sits in the wall. */
	const near = (p: XZ): number => {
		let best = -1,
			bd = Infinity;
		for (let di = -4; di <= 4; di++)
			for (let dj = -4; dj <= 4; dj++) {
				const k = cellOf([p[0] + di * CELL, p[1] + dj * CELL]);
				if (k >= 0 && free[k] && Math.hypot(di, dj) < bd) {
					bd = Math.hypot(di, dj);
					best = k;
				}
			}
		return best;
	};
	const reach = (from: number): Uint8Array => {
		const seen = new Uint8Array(nx * nz);
		if (from < 0) return seen;
		const queue = [from];
		seen[from] = 1;
		while (queue.length) {
			const k = queue.pop()!;
			const i = k % nx,
				j = (k - i) / nx;
			for (const [di, dj] of [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1]
			] as const) {
				const ii = i + di,
					jj = j + dj;
				if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
				const n = ii + jj * nx;
				if (free[n] && !seen[n]) {
					seen[n] = 1;
					queue.push(n);
				}
			}
		}
		return seen;
	};
	return { near, reach };
}
