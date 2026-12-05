import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { describe, expect, it } from 'vitest';
import { MODELS } from '../config';
import { QUIET } from './build';
import {
	bakeToRestPose,
	joinByMaterial,
	pruneMaps,
	resizeTextures,
	simplifyTo,
	weldVertices
} from '../stages';
import {
	deviationIfLost,
	indexSurfaces,
	longestAxisOf,
	measureDeviation,
	readPartSurfaces,
	samplePart
} from './deviation';
import type { PartSurface, Vec3 } from './deviation';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** A triangle as a part, from three corners. */
const triangle = (name: string, a: Vec3, b: Vec3, c: Vec3): PartSurface => ({
	name,
	tris: Float64Array.from([...a, ...b, ...c])
});

/** An axis-aligned unit square at height z, as two triangles. */
const square = (name: string, z: number): PartSurface => ({
	name,
	tris: Float64Array.from([0, 0, z, 1, 0, z, 1, 1, z, 0, 0, z, 1, 1, z, 0, 1, z])
});

const index = (parts: PartSurface[]) => indexSurfaces(parts)!;

describe('nearestDistance', () => {
	// The distance is the whole measure, so it is checked against distances that
	// can be worked out on paper rather than against itself.
	const unit = index([triangle('t', [0, 0, 0], [1, 0, 0], [0, 1, 0])]);

	it('measures to the face, the edge and the corner', () => {
		// Straight above the interior: the plane distance.
		expect(distanceOf(unit, [0.2, 0.2, 0.5])).toBeCloseTo(0.5, 10);
		// Past the corner at (1,0,0): the corner.
		expect(distanceOf(unit, [2, 0, 0])).toBeCloseTo(1, 10);
		// Off the hypotenuse: its midpoint, at sqrt(1/2).
		expect(distanceOf(unit, [1, 1, 0])).toBeCloseTo(Math.SQRT1_2, 10);
		// On the surface.
		expect(distanceOf(unit, [0.25, 0.25, 0])).toBeCloseTo(0, 10);
	});

	it('finds the surface from far outside the grid it was built over', () => {
		// The grid is sized from the indexed geometry, so a query 100 units away
		// starts outside it entirely. The ring search has to walk back in.
		expect(distanceOf(unit, [0, 0, 100])).toBeCloseTo(100, 10);
		expect(distanceOf(unit, [-50, -50, 0])).toBeCloseTo(Math.hypot(50, 50), 10);
	});
});

/** nearestDistance, through measureDeviation, so the exported path is what is tested. */
function distanceOf(target: ReturnType<typeof index>, point: Vec3): number {
	const probe: PartSurface = { name: 'p', tris: Float64Array.from([...point, ...point, ...point]) };
	// scale 1 reports raw distance rather than a fraction.
	return measureDeviation([probe], target, { scale: 1 })[0]!.max;
}

describe('samplePart', () => {
	it('samples a part on its own surface and nowhere else', () => {
		const part = square('s', 3);
		const samples = samplePart(part, 8);
		expect(samples.length).toBe(24);
		for (let k = 0; k < 8; k++) {
			expect(samples[k * 3]).toBeGreaterThanOrEqual(0);
			expect(samples[k * 3]).toBeLessThanOrEqual(1);
			expect(samples[k * 3 + 2]).toBe(3);
		}
		// Deterministic, so the figures on the page do not move between runs.
		expect(Array.from(samplePart(part, 8))).toEqual(Array.from(samplePart(part, 8)));
	});
});

describe('deviationIfLost', () => {
	it('reads the gap to the nearest surviving surface', () => {
		// Two parallel squares a quarter of the model apart. Lose either and the
		// nearest remaining surface is a quarter of the longest axis away.
		const parts = [square('low', 0), square('high', 0.25)];
		const lost = deviationIfLost(parts, { scale: longestAxisOf(parts) });
		expect(lost).toHaveLength(2);
		for (const part of lost) expect(part.p95).toBeCloseTo(0.25, 6);
	});

	// `halfExtents` is what the page sizes a marker from, and the reason it
	// exists is that `radius` could not: a flat 1x1 square and a 1x1x1 cube have
	// the same half-diagonal, so a marker built from `radius` was as wide as a
	// long part is long. These numbers are readable off the `square` helper —
	// half a unit in x and y, nothing in z — which is the point: a value that
	// drives what David sees should be checkable on paper.
	it('reports the part box per axis, not just its diagonal', () => {
		// `measureDeviation`, not `deviationIfLost`: the latter leaves the box
		// zeroed because nothing reads it, and it is the former that feeds the
		// page's markers (`build.ts` → `measureAgainstSource`). Written against
		// the wrong one first, which is exactly what the assertion caught.
		const parts = [square('low', 0), square('high', 0.25)];
		const measured = measureDeviation(parts, index(parts), { scale: 1 });
		const low = measured.find((d) => d.name === 'low')!;
		expect(low.halfExtents[0]).toBeCloseTo(0.5, 10);
		expect(low.halfExtents[1]).toBeCloseTo(0.5, 10);
		// Flat: the axis a cube-shaped marker would have got wrong.
		expect(low.halfExtents[2]).toBeCloseTo(0, 10);
		// And the diagonal it replaces still agrees with those extents.
		expect(low.radius).toBeCloseTo(Math.hypot(1, 1, 0) / 2, 10);
		expect(low.centre[2]).toBeCloseTo(0, 10);
		expect(measured.find((d) => d.name === 'high')!.centre[2]).toBeCloseTo(0.25, 10);
	});

	it('is blind to a part flush against a survivor, which is its documented limit', () => {
		// Coincident surfaces. Delete one and the other still covers every point
		// it occupied, so the measure reads no change — and must be reported as a
		// detector with a hole rather than as assurance.
		const parts = [square('a', 0), square('b', 0), square('far', 1)];
		const lost = deviationIfLost(parts, { scale: longestAxisOf(parts) });
		const byName = new Map(lost.map((d) => [d.name, d.p95]));
		expect(byName.get('a')).toBeCloseTo(0, 10);
		expect(byName.get('b')).toBeCloseTo(0, 10);
		expect(byName.get('far')).toBeCloseTo(1, 6);
	});
});

// ---------------------------------------------------------------------------
// The hero, which is the model the page carries a load for
// ---------------------------------------------------------------------------

/**
 * The numbers this test pins, all measured on the real hero source:
 *
 *  - Against an **unsimplified** run of the same stages, every one of the 200
 *    parts deviates by exactly 0.000%. The measure has no false-positive floor,
 *    which is what makes a non-zero reading mean something. (Same property the
 *    occupancy grid was tuned for in `sanity.ts`, and the same reason.)
 *  - Against the **shipping** rung (target 90,000, reaching 147,118), the worst
 *    part reads 0.428% of the model's longest axis and the median part reads
 *    0.000%. So the shortlist the page shows is drawn from a handful of genuine
 *    outliers, not from noise.
 *  - A part **deleted outright** would read above that 0.428% ceiling for 119 of
 *    the 200 parts. That is the detection rate, and the other 81 are the hole:
 *    they sit flush against a neighbour that still covers them.
 *
 * 119 of 200 is 60%, against the occupancy grid's measured 21 of 125 — one part
 * in six — which is what got per-part collapse detection cut (`CutList.md`). The
 * bands below are wide on purpose: they exist to fail if the measure goes blind
 * or starts flagging everything, not to freeze a figure.
 */
describe('the hero', () => {
	it('reads zero against an unsimplified run, and ranks real outliers against the shipping rung', async () => {
		const hero = MODELS.find((m) => m.id === 'vermillion')!;
		const settings = hero.variants.slice!;
		const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
		// Joined to the repo root like build.ts does, rather than read relative to
		// whatever directory vitest happened to start in.
		const sourcePath = join(REPO_ROOT, hero.source);

		const source = await io.read(sourcePath);
		source.setLogger(QUIET);
		const sourceParts = readPartSurfaces(source);
		const scale = longestAxisOf(sourceParts);
		expect(sourceParts).toHaveLength(200);

		/** The hero through the geometry stages, at a triangle target or without one. */
		const run = async (target: number | null) => {
			const doc = await io.read(sourcePath);
			// `prune` narrates every property it collects. Four rungs of that is
			// forty lines of correct behaviour burying anything worth reading.
			doc.setLogger(QUIET);
			await pruneMaps(doc, settings.keepMaps);
			await resizeTextures(doc, settings.maxTextureSize);
			await bakeToRestPose(doc);
			await joinByMaterial(doc);
			await weldVertices(doc);
			if (target !== null) await simplifyTo(doc, target);
			return measureDeviation(sourceParts, index(readPartSurfaces(doc)), { scale });
		};

		const untouched = await run(null);
		expect(untouched).toHaveLength(200);
		expect(Math.max(...untouched.map((d) => d.max))).toBeCloseTo(0, 6);

		const shipping = await run(settings.targetTriangles);
		const worst = shipping[0]!;
		// Ordered worst first, and the worst is a real displacement rather than a
		// rounding artefact.
		expect(worst.p95).toBeGreaterThan(0.002);
		expect(worst.p95).toBeLessThan(0.02);
		expect(worst.p95).toBeGreaterThanOrEqual(shipping[1]!.p95);
		// Most of the model is untouched, which is what makes the top of the list
		// worth looking at.
		const median = [...shipping].sort((a, b) => a.p95 - b.p95)[Math.floor(shipping.length / 2)]!;
		expect(median.p95).toBeCloseTo(0, 6);

		// And the detection rate, against that same worst legitimate reading.
		const lost = deviationIfLost(sourceParts, { scale });
		const detected = lost.filter((d) => d.p95 > worst.p95).length;
		expect(detected).toBeGreaterThan(90);
		expect(detected).toBeLessThan(170);
	});
});
