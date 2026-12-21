// A bed nearly touching a round tower's curved wall cut off part of the bedroom
// on foot (#2376). Checked on the game's own pipeline: the city as it boots,
// its foot world's boxes (walls and furniture), the pilot's own push-out.
import { describe, expect, it } from 'vitest';
import { cityProxies } from './biome';
import { cityLayout } from './simCity';
import { createFootWorld } from '../onfoot/world';
import { PILOT, pushClear } from '../onfoot/pilot';
import type { XZ } from './interior';

/** The fill's grid (m). */
const CELL = 0.05;

describe('bedrooms on foot (#2376)', () => {
	const layout = cityLayout('', 1);
	const world = createFootWorld(layout, cityProxies(layout), { offices: true });

	/** The pockets of a floor's free floor, a square metre or more, that a pilot cannot walk into from the stair. */
	function cutOff(id: number, k: number): string[] {
		const inside = world.interior(id);
		const floor = inside.floors[k]!;
		const xs = floor.outline.map((p) => p[0]),
			zs = floor.outline.map((p) => p[1]);
		const x0 = Math.min(...xs),
			z0 = Math.min(...zs);
		const nx = Math.ceil((Math.max(...xs) - x0) / CELL),
			nz = Math.ceil((Math.max(...zs) - z0) / CELL);
		const mx = (x0 + Math.max(...xs)) / 2,
			mz = (z0 + Math.max(...zs)) / 2;
		const reach = Math.hypot(Math.max(...xs) - x0, Math.max(...zs) - z0);
		const above = floor.y + PILOT.stepUp,
			below = floor.y + PILOT.headroom;
		const boxes = [...world.near(mx, mz, reach, above, below)];
		const r = PILOT.radius;
		const at = (i: number, j: number): XZ => [x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL];
		// A cell is free when the pilot stands there and is not pushed.
		const free = new Uint8Array(nx * nz);
		for (let i = 0; i < nx; i++)
			for (let j = 0; j < nz; j++) {
				const c = at(i, j);
				const p = { x: c[0], z: c[1] };
				pushClear(boxes, p, above, below, r);
				if (Math.hypot(p.x - c[0], p.z - c[1]) < 1e-6) free[i + j * nx] = 1;
			}
		// From the free cell nearest the stair's door.
		const door = inside.stair.door;
		let start = -1,
			best = Infinity;
		for (let n = 0; n < nx * nz; n++) {
			if (!free[n]) continue;
			const c = at(n % nx, Math.floor(n / nx));
			const d = Math.hypot(c[0] - door[0], c[1] - door[1]);
			if (d < best) [best, start] = [d, n];
		}
		const seen = new Uint8Array(nx * nz);
		const stack = [start];
		seen[start] = 1;
		while (stack.length) {
			const n = stack.pop()!;
			const i = n % nx,
				j = Math.floor(n / nx);
			for (const [di, dj] of [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1]
			] as const) {
				const a = i + di,
					b = j + dj;
				if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
				const m = a + b * nx;
				if (free[m] && !seen[m]) {
					seen[m] = 1;
					stack.push(m);
				}
			}
		}
		// Free floor inside the walls the fill never reached, in pockets.
		const out: string[] = [];
		const poly = floor.outline;
		const inside_ = (q: XZ) => {
			let c = false;
			for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
				const A = poly[a]!,
					B = poly[b]!;
				if (
					A[1] > q[1] !== B[1] > q[1] &&
					q[0] < ((B[0] - A[0]) * (q[1] - A[1])) / (B[1] - A[1]) + A[0]
				)
					c = !c;
			}
			return c;
		};
		const pocket = new Uint8Array(nx * nz);
		for (let n0 = 0; n0 < nx * nz; n0++) {
			if (!free[n0] || seen[n0] || pocket[n0]) continue;
			if (!inside_(at(n0 % nx, Math.floor(n0 / nx)))) continue;
			const cells: number[] = [n0];
			pocket[n0] = 1;
			for (let q = 0; q < cells.length; q++) {
				const n = cells[q]!;
				const i = n % nx,
					j = Math.floor(n / nx);
				for (const m of [n + 1, n - 1, n + nx, n - nx]) {
					if (m < 0 || m >= nx * nz) continue;
					if (Math.abs((m % nx) - i) + Math.abs(Math.floor(m / nx) - j) !== 1) continue;
					if (free[m] && !seen[m] && !pocket[m]) {
						pocket[m] = 1;
						cells.push(m);
					}
				}
			}
			const area = cells.length * CELL * CELL;
			if (area < 1) continue;
			const c = at(cells[0]! % nx, Math.floor(cells[0]! / nx));
			out.push(
				`${id}/${k}: ${area.toFixed(2)} m² cut off near (${c[0].toFixed(1)}, ${c[1].toFixed(1)})`
			);
		}
		return out;
	}

	for (const [id, k] of [
		[240, 5],
		[585, 4]
	] as const)
		it(`seed 1, building ${id} floor ${k}: no floor cut off on foot`, () => {
			expect(cutOff(id, k)).toEqual([]);
		}, 120_000);

	// A kitchen's dining set near the curved wall did the same (#2399).
	for (const [id, k] of [
		[240, 3],
		[522, 4]
	] as const)
		it(`seed 1, building ${id} floor ${k}: the dining set leaves no floor cut off`, () => {
			expect(cutOff(id, k)).toEqual([]);
		}, 120_000);
});
