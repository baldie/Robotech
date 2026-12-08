// The stairwell as drawn (#311): look out of the well from inside it, at
// every slab line, and the first face you see must be the well's own side,
// the slab's edge or a flight: never a room beyond through a gap.
import { describe, expect, it } from 'vitest';
import { interiorFor, type Interior } from '../../core/city/interior';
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

/** The stair's own frame: `a` across the flights, `b` from the core's door to its back wall; b = 0 at the hole's near edge. */
function frameOf(inside: Interior) {
	const c = inside.stair.core;
	const mid = [(c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2] as const;
	const door = inside.stair.door;
	const l = Math.hypot(mid[0] - door[0], mid[1] - door[1]);
	const bd = [(mid[0] - door[0]) / l, (mid[1] - door[1]) / l] as const;
	const origin = [mid[0] - bd[0] * 1.2, mid[1] - bd[1] * 1.2] as const;
	const ad = [-bd[1], bd[0]] as const;
	const world = (a: number, b: number, y: number): V => [
		origin[0] + ad[0] * a + bd[0] * b,
		y,
		origin[1] + ad[1] * a + bd[1] * b
	];
	const dir = (a: number, b: number): V => {
		const m = Math.hypot(a, b);
		return [(ad[0] * a + bd[0] * b) / m, 0, (ad[1] * a + bd[1] * b) / m];
	};
	const local = (p: V) => {
		const x = p[0] - origin[0],
			z = p[2] - origin[1];
		return { a: x * ad[0] + z * ad[1], b: x * bd[0] + z * bd[1] };
	};
	return { world, dir, local };
}

// The building Options -> Experimental -> Inside a building opens (city seed 1),
// its lower floors only: every storey's well is built the same way, and
// src/core/city/stairwell.test.ts holds the rules on more buildings.
const seed = 1;
const id = 90;
const FLOORS = [0, 1, 2, 3];

describe('the stairwell as drawn (#311)', () => {
	it('shows only the well, the slab edge or the stair when you look out of it at a slab line', () => {
		const city = cityLayout(seed);
		const inside = interiorFor(city, id);
		const g = buildInterior(inside, city.buildings[id]!, { floors: FLOORS }).solid;
		const { world, dir, local } = frameOf(inside);
		for (let k = 1; k <= FLOORS.at(-1)!; k++) {
			const y0 = inside.floors[k]!.y;
			for (const y of [y0 - 0.27, y0 - 0.15, y0 - 0.03]) {
				const at = `seed ${seed} building ${id}, ${(y0 - y).toFixed(2)} m under floor ${k}`;
				// Over the half landing below: out to both sides and the back.
				const o = world(0, 3.2, y);
				for (const [da, db] of [
					[1, 0],
					[-1, 0],
					[0, 1],
					[1, 1],
					[-1, 1]
				] as const) {
					const hit = firstHit(g, o, dir(da, db));
					expect(hit, `${at}: nothing towards ${da},${db}`).not.toBeNull();
					const p = local(hit!.p);
					expect(Math.abs(p.a), `${at}: out past the side towards ${da},${db}`).toBeLessThan(
						1.5 + 0.02
					);
					expect(p.b, `${at}: out past the back towards ${da},${db}`).toBeLessThan(3.8 + 0.02);
				}
				// Back towards the door, over each flight: the slab's edge or the flight's top.
				for (const a of [-0.8, 0.8]) {
					const hit = firstHit(g, world(a, 1.2, y), dir(0, -1));
					expect(hit, `${at}: nothing towards the door`).not.toBeNull();
					expect(local(hit!.p).b, `${at}: into the slab at a ${a}`).toBeGreaterThan(-0.02);
				}
			}
		}
	});
});
