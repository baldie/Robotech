// The stairwell as drawn (#311, #533): look out of a floor's stair hole from
// inside it, at the slab's line, and the first face you see must be the
// slab's edge or the stair: never a room beyond through a gap.
import { describe, expect, it } from 'vitest';
import { interiorFor } from '../../core/city/interior';
import { cityLayout } from '../../core/city/layout';
import type { Geo } from './geometry';
import { buildInterior } from './interior';

type V = readonly [number, number, number];

/** The nearest face turned towards the ray (back faces cull, as on screen), or null. */
function firstHit(g: Geo, o: V, d: V): { t: number; p: V } | null {
	let best = Infinity;
	const P = g.positions,
		I = g.indices;
	for (let k = 0; k < I.length; k += 3) {
		const a = I[k]! * 3,
			b = I[k + 1]! * 3,
			c = I[k + 2]! * 3;
		const e1 = [P[b]! - P[a]!, P[b + 1]! - P[a + 1]!, P[b + 2]! - P[a + 2]!];
		const e2 = [P[c]! - P[a]!, P[c + 1]! - P[a + 1]!, P[c + 2]! - P[a + 2]!];
		// Facing: the stored normal against the ray.
		const n = I[k]! * 3;
		if (g.normals[n]! * d[0] + g.normals[n + 1]! * d[1] + g.normals[n + 2]! * d[2] >= 0) continue;
		const h = [
			d[1] * e2[2]! - d[2] * e2[1]!,
			d[2] * e2[0]! - d[0] * e2[2]!,
			d[0] * e2[1]! - d[1] * e2[0]!
		];
		const det = e1[0]! * h[0]! + e1[1]! * h[1]! + e1[2]! * h[2]!;
		if (Math.abs(det) < 1e-12) continue;
		const f = 1 / det;
		const s = [o[0] - P[a]!, o[1] - P[a + 1]!, o[2] - P[a + 2]!];
		const u = f * (s[0]! * h[0]! + s[1]! * h[1]! + s[2]! * h[2]!);
		if (u < -1e-7 || u > 1 + 1e-7) continue;
		const q = [
			s[1]! * e1[2]! - s[2]! * e1[1]!,
			s[2]! * e1[0]! - s[0]! * e1[2]!,
			s[0]! * e1[1]! - s[1]! * e1[0]!
		];
		const v = f * (d[0] * q[0]! + d[1] * q[1]! + d[2] * q[2]!);
		if (v < -1e-7 || u + v > 1 + 1e-7) continue;
		const t = f * (e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!);
		if (t > 1e-6 && t < best) best = t;
	}
	return best === Infinity
		? null
		: { t: best, p: [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best] };
}

// The building Options -> Experimental -> Inside a building opens (city seed 1),
// its lower floors only: every storey's hole is built the same way, and
// src/core/city/stairwell.test.ts holds the rules on more buildings.
const seed = 1;
const id = 90;
const FLOORS = [0, 1, 2, 3];

describe('the open stair as drawn (#533)', () => {
	it('closes every hole’s edge with the slab’s: no gap between storeys to see through', () => {
		const city = cityLayout(seed);
		const inside = interiorFor(city, id);
		const g = buildInterior(inside, city.buildings[id]!, { floors: FLOORS }).solid;
		for (let k = 1; k <= FLOORS.at(-1)!; k++) {
			const f = inside.floors[k]!;
			const h = f.floorHole!;
			const cx = (h.x0 + h.x1) / 2,
				cz = (h.z0 + h.z1) / 2;
			for (const y of [f.y - 0.27, f.y - 0.15, f.y - 0.03]) {
				const at = `seed ${seed} building ${id}, ${(f.y - y).toFixed(2)} m under floor ${k}`;
				// Out across the lane, both ways, from along its length: the slab's edge.
				const across: readonly [number, number] = h.x1 - h.x0 < h.z1 - h.z0 ? [1, 0] : [0, 1];
				const along: readonly [number, number] = [across[1], across[0]];
				const half = (Math.abs(along[0]) * (h.x1 - h.x0) + Math.abs(along[1]) * (h.z1 - h.z0)) / 2;
				for (const t of [-0.6, -0.2, 0.2, 0.6])
					for (const s of [-1, 1]) {
						const o: V = [cx + along[0] * half * t, y, cz + along[1] * half * t];
						const hit = firstHit(g, o, [across[0] * s, 0, across[1] * s]);
						expect(hit, `${at}: nothing out of the hole`).not.toBeNull();
						const p = hit!.p;
						expect(
							p[0] >= h.x0 - 0.02 &&
								p[0] <= h.x1 + 0.02 &&
								p[2] >= h.z0 - 0.02 &&
								p[2] <= h.z1 + 0.02,
							`${at}: seen through past the hole's edge at ${p[0].toFixed(2)}, ${p[2].toFixed(2)}`
						).toBe(true);
					}
			}
		}
	});
});
