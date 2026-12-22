import { describe, expect, it } from 'vitest';
import { levelsOf, macrossCity, platformTop, TRACKS, trackZ, TRAM } from '../../core/city/levels';
import { carFittings, carSpans, doorSide, doorSpans, TRAM_CAR } from '../../core/city/trams';
import { Geo, type V3 } from './geometry';
import { furnish, LEAF_SLIDE, NOSE, sweepStations, trainGeometry } from './trains';

/**
 * The trams' drawn doorways (#1087): with the doors open, nothing is drawn
 * in a doorway, seen from outside or in, on either train and at every door.
 * Before, the side's sweep ran from one nose straight to the other nose's
 * first slice as a single nose strip, closing every doorway with the lower
 * body and the window band's glass.
 */
const tram = levelsOf(macrossCity(7)).tram!;

interface Box {
	readonly min: V3;
	readonly max: V3;
}

/** Whether a triangle crosses the box's inside: clipped by its six planes, something with area is left. */
function crosses(tri: readonly V3[], box: Box): boolean {
	let poly: V3[] = [...tri];
	for (let axis = 0; axis < 3 && poly.length; axis++) {
		for (const [bound, keep] of [
			[box.min[axis]!, 1],
			[box.max[axis]!, -1]
		] as const) {
			const out: V3[] = [];
			const d = (p: V3) => keep * (p[axis]! - bound);
			for (let i = 0; i < poly.length; i++) {
				const p = poly[i]!,
					q = poly[(i + 1) % poly.length]!;
				const dp = d(p),
					dq = d(q);
				if (dp >= 0) out.push(p);
				if (dp >= 0 !== dq >= 0) {
					const t = dp / (dp - dq);
					out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), p[2] + t * (q[2] - p[2])]);
				}
			}
			poly = out;
		}
	}
	if (poly.length < 3) return false;
	// Its area: a sliver along a face of the box is not in it.
	let area = 0;
	for (let i = 1; i + 1 < poly.length; i++) {
		const a = poly[0]!,
			b = poly[i]!,
			c = poly[i + 1]!;
		const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
			v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		area +=
			Math.hypot(
				u[1]! * v[2]! - u[2]! * v[1]!,
				u[2]! * v[0]! - u[0]! * v[2]!,
				u[0]! * v[1]! - u[1]! * v[0]!
			) / 2;
	}
	return area > 1e-6;
}

/** How many of `geo`'s triangles cross `box`, the geometry moved `dx` along x. */
function trianglesIn(geo: Geo, box: Box, dx = 0): number {
	const p = geo.positions,
		ix = geo.indices;
	const at = (i: number): V3 => [p[i * 3]! + dx, p[i * 3 + 1]!, p[i * 3 + 2]!];
	let n = 0;
	for (let t = 0; t < ix.length; t += 3)
		if (crosses([at(ix[t]!), at(ix[t + 1]!), at(ix[t + 2]!)], box)) n++;
	return n;
}

/** The doorway's opening on `side` of the train on track `k`: through the whole wall, a hair in from the jambs, sill and head. */
function opening(k: (typeof TRACKS)[number], d: { a: number; b: number }, side: 1 | -1): Box {
	const c = trackZ(tram, k);
	const w = TRAM.car.width / 2;
	const floor = platformTop(tram);
	// From inside the inner wall's face (w - 0.16) to beyond the outer skin.
	const z0 = c + side * (w - 0.2),
		z1 = c + side * (w + 0.1);
	return {
		min: [d.a + 0.05, floor + 0.02, Math.min(z0, z1)],
		max: [d.b - 0.05, floor + TRAM_CAR.door.height - 0.02, Math.max(z0, z1)]
	};
}

describe('the trams’ doorways as drawn (#1087)', () => {
	it('sweeps each car through both noses’ last slices, so its middle is one stretch of spans', () => {
		for (const car of carSpans()) {
			const xs = sweepStations(car.a, car.b);
			const middle = xs.findIndex((s, i) => s.e >= NOSE && xs[i + 1]?.e === NOSE);
			expect(middle).toBeGreaterThanOrEqual(0);
			expect(xs[middle]!.x).toBeCloseTo(car.a + NOSE, 9);
			expect(xs[middle + 1]!.x).toBeCloseTo(car.b - NOSE, 9);
			expect(xs[0]!.x).toBe(car.a);
			expect(xs[xs.length - 1]!.x).toBe(car.b);
		}
	});

	it.each(TRACKS.map((k) => [k]))(
		'track %i: every island-side doorway is empty with the doors open, and closed by its leaves with them shut',
		(k) => {
			const g = trainGeometry(tram, k);
			const side = doorSide(k);
			for (const d of doorSpans()) {
				const box = opening(k, d, side);
				const where = `track ${k}, door at ${d.a.toFixed(2)}`;
				expect(trianglesIn(g.body, box), `${where}: the body`).toBe(0);
				expect(trianglesIn(g.glass, box), `${where}: the glass`).toBe(0);
				// Slid open, as index.ts slides them.
				expect(trianglesIn(g.leaves[0], box, -LEAF_SLIDE), `${where}: the - leaf`).toBe(0);
				expect(trianglesIn(g.leaves[1], box, LEAF_SLIDE), `${where}: the + leaf`).toBe(0);
				// Shut, they fill it: the box is where the doorway is.
				expect(trianglesIn(g.leaves[0], box) + trianglesIn(g.leaves[1], box)).toBeGreaterThan(0);
			}
		}
	);

	it.each(TRACKS.map((k) => [k]))(
		'track %i: every car’s fittings are drawn where they stand, for under 1,000 triangles a car (#1088)',
		(k) => {
			const g = trainGeometry(tram, k);
			const c = trackZ(tram, k);
			const floor = platformTop(tram);
			for (const [index, car] of carSpans().entries()) {
				const mid = (car.a + car.b) / 2;
				const fits = carFittings(index);
				for (const f of fits.filter(
					(f) => f.kind === 'seat' || f.kind === 'pole' || f.kind === 'console'
				)) {
					const box: Box = {
						min: [mid + f.x0 - 0.01, floor + f.y0 - 0.01, c + f.z0 - 0.01],
						max: [mid + f.x1 + 0.01, floor + f.y1 + 0.01, c + f.z1 + 0.01]
					};
					expect(trianglesIn(g.body, box), `car ${index}: ${f.kind}`).toBeGreaterThan(0);
				}
				const alone = new Geo();
				furnish(alone, fits, mid, floor, c);
				expect(alone.triangleCount).toBeGreaterThan(0);
				expect(alone.triangleCount).toBeLessThan(1000);
			}
		}
	);

	it.each(TRACKS.map((k) => [k]))(
		'track %i: the far side’s doors are drawn shut, and the wall between doorways is drawn',
		(k) => {
			const g = trainGeometry(tram, k);
			const far = -doorSide(k) as 1 | -1;
			for (const d of doorSpans())
				expect(trianglesIn(g.body, opening(k, d, far))).toBeGreaterThan(0);
			// A stretch of wall between a car's two doors, on the island side.
			for (const car of carSpans()) {
				const mid = (car.a + car.b) / 2;
				const wall = opening(k, { a: mid - 1, b: mid + 1 }, doorSide(k));
				expect(trianglesIn(g.body, wall) + trianglesIn(g.glass, wall)).toBeGreaterThan(0);
			}
		}
	);
});
