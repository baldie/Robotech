import { describe, expect, it } from 'vitest';
import { box, localTop, pushOut, raycast, sweep, type Box } from '../collision/proxy';
import { castSurface, fitFace, scorchSurfaces } from '../exhaust/scorch';
import { heightAbove } from '../gear/gear';
import { cityProxies, partBox } from './biome';
import { collapseBoxes, partBoxes, restoreBoxes, rubbleShape } from './ruin';
import { cityOf, slantedOf, slantShotsChecks } from './slantShots.checks';

/**
 * A 20 x 30 x 20 m block whose top falls 10 m toward +x: 30 m tall at x = -10,
 * 20 m at x = +10. A wedge with side `x1`.
 */
function wedge(): Box {
	return {
		...box({ x: 0, y: 15, z: 0 }, { x: 10, y: 15, z: 10 }),
		slope: { axis: 'x', sign: 1, drop: 10 }
	};
}
/** The slant's height over x. */
const slant = (x: number) => 30 - (10 * (x + 10)) / 20;

describe('the air over a slanted roof is air (#793)', () => {
	// Every third wedge of one city; every wedge of more cities is in
	// slantShots.sweep.test.ts, which `npm run ci` and CI run (#472).
	slantShotsChecks([5], 3);

	it('gives every wedge in the city its slant, and every other part none', () => {
		const layout = cityOf(5);
		expect(slantedOf(layout).length).toBeGreaterThan(0);
		for (const b of layout.buildings)
			for (const p of b.parts) expect(!!partBox(p).slope).toBe(p.shape === 'wedge' && !!p.slope);
	});

	it('lets a ray through the wedge of air over the slant, and stops one at the roof', () => {
		const b = wedge();
		// Over the low end, 5 m under where a flat roof would be: air, end to end.
		expect(raycast([b], { x: 8, y: 25, z: -20 }, { x: 0, y: 0, z: 1 }, 40)).toBeNull();
		expect(
			castSurface(scorchSurfaces([b]), { x: 8, y: 25, z: -20 }, { x: 0, y: 0, z: 1 }, 40)
		).toBeNull();
		// Straight down onto it: the slant, not the old flat top.
		expect(raycast([b], { x: 5, y: 40, z: 0 }, { x: 0, y: -1, z: 0 }, 50)).toBeCloseTo(
			40 - slant(5),
			9
		);
		const hit = castSurface(scorchSurfaces([b]), { x: 5, y: 40, z: 0 }, { x: 0, y: -1, z: 0 }, 50)!;
		expect(hit.axis).toBe(3);
		expect(hit.point.y).toBeCloseTo(slant(5), 9);
		// The slant's normal: up, leaning toward the low side.
		expect(hit.normal.x).toBeGreaterThan(0);
		expect(Math.hypot(hit.normal.x, hit.normal.y, hit.normal.z)).toBeCloseTo(1, 12);
		expect(hit.normal.x / hit.normal.y).toBeCloseTo(0.5, 9);
		// Across, at the old top's height from the low side: in over the low wall, onto the slant.
		const level = raycast([b], { x: 20, y: 25, z: 0 }, { x: -1, y: 0, z: 0 }, 40);
		expect(20 - level!).toBeCloseTo(0, 9); // where the slant is 25 m up: x = 0
		// The walls under it are walls: the low wall, under its top.
		expect(raycast([b], { x: 20, y: 18, z: 0 }, { x: -1, y: 0, z: 0 }, 40)).toBeCloseTo(10, 9);
		// A ray starting inside still meets it at once.
		expect(raycast([b], { x: 0, y: 5, z: 0 }, { x: 0, y: 1, z: 0 }, 40)).toBe(0);
	});

	it('keeps a mark on the slant on the slant, and one on a wall under it', () => {
		const b = wedge();
		const s = scorchSurfaces([b]);
		const down = castSurface(s, { x: 9.9, y: 40, z: 0 }, { x: 0, y: -1, z: 0 }, 50)!;
		const fit = fitFace({
			hit: down,
			size: 0.5,
			strength: 1,
			along: { x: 0, y: 0, z: 1 },
			stretch: 1
		});
		// Slid in from the low edge, still on the slant.
		expect(fit.hit.point.x).toBeLessThan(9.6);
		expect(fit.hit.point.y).toBeCloseTo(slant(fit.hit.point.x), 9);
		// On the gable end, by the slant: slid down under it.
		const side = castSurface(s, { x: 9, y: 20.4, z: -20 }, { x: 0, y: 0, z: 1 }, 40)!;
		expect(side.axis).toBe(2);
		const kept = fitFace({
			hit: side,
			size: 0.5,
			strength: 1,
			along: { x: 1, y: 0, z: 0 },
			stretch: 1
		});
		expect(kept.hit.point.y + 0.5).toBeLessThanOrEqual(slant(kept.hit.point.x + 0.5) + 1e-9);
	});

	it('lands on the slant and grazes it, and nothing in the air over it', () => {
		const b = wedge();
		expect(localTop(b, 10, 0)).toBeCloseTo(5, 12);
		expect(localTop(b, -10, 0)).toBeCloseTo(15, 12);
		expect(heightAbove([b], { x: 5, y: 30, z: 0 })).toBeCloseTo(30 - slant(5), 9);
		// Where the flat top was, over the low end: nothing to push.
		expect(pushOut([b], { x: 8, y: 29, z: 0 }, 1)).toBeNull();
		// Just over the slant: pushed out along its normal.
		const n = { x: 0.5 / Math.hypot(0.5, 1), y: 1 / Math.hypot(0.5, 1), z: 0 };
		const on = { x: 0 + n.x * 0.5, y: slant(0) + n.y * 0.5, z: 0 };
		const out = pushOut([b], on, 1)!;
		expect(out.normal.x).toBeCloseTo(n.x, 9);
		expect(out.normal.y).toBeCloseTo(n.y, 9);
		expect(out.depth).toBeCloseTo(0.5, 9);
		// Inside, nearer the slant than any wall: out through the slant.
		const inside = pushOut([b], { x: 0, y: slant(0) - 0.2, z: 0 }, 1)!;
		expect(inside.normal.y).toBeGreaterThan(0.8);
		expect(inside.position.y).toBeGreaterThan(slant(0));
		// A sphere flown over the low end at the old top's height goes through untouched.
		const pass = sweep([b], { x: 8, y: 27, z: -20 }, { x: 8, y: 27, z: 20 }, 1);
		expect(pass.normal).toBeNull();
	});

	it('leaves a fallen wedge level on its pile, and gives the slant back on a new run', () => {
		const layout = cityOf(5);
		const { id } = slantedOf(layout)[0]!;
		const proxies = cityProxies(layout);
		const mine = partBoxes(layout, proxies, id).find((b) => b.slope)!;
		const before = { ...mine.slope! };
		const was = collapseBoxes(layout, proxies, id, rubbleShape(layout, id));
		expect(mine.slope).toBeUndefined();
		restoreBoxes(was);
		expect(mine.slope).toEqual(before);
	});
});
