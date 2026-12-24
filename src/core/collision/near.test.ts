import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { FIGHTER_SHAPE } from './fighterShape';
import { nearBoxes } from './near';
import { shapeReach, sweep, sweepShape } from './proxy';
import { hullProxies } from './sdf1b';

const hull = hullProxies().open;

describe('looking only at the boxes near the craft (#2878)', () => {
	it('ends each sweep exactly where looking at them all does', () => {
		const near = nearBoxes(hull);
		const rnd = seeded(1);
		let hits = 0;
		for (let i = 0; i < 150; i++) {
			// From just over some plate, a step into it or past it.
			const { center: c, half: h } = hull[Math.floor(rnd() * hull.length)]!;
			const from = {
				x: c.x + (rnd() * 2 - 1) * h.x,
				y: c.y + h.y + 8,
				z: c.z + (rnd() * 2 - 1) * h.z
			};
			const to = { x: from.x + rnd() * 6 - 3, y: from.y - rnd() * 9, z: from.z + rnd() * 6 - 3 };
			const orientation = { x: 0, y: 0, z: 0, w: 1 };
			const ball = sweep(hull, from, to, 7);
			if (ball.normal) hits++;
			expect(sweep(near(from, to, 7), from, to, 7)).toEqual(ball);
			expect(
				sweepShape(near(from, to, shapeReach(FIGHTER_SHAPE)), from, to, orientation, FIGHTER_SHAPE)
			).toEqual(sweepShape(hull, from, to, orientation, FIGHTER_SHAPE));
		}
		expect(hits).toBeGreaterThan(50);
	});

	it('finds nothing far from every box', () => {
		const p = { x: 1e4, y: 1e4, z: 1e4 };
		expect(nearBoxes(hull)(p, p, 7)).toEqual([]);
	});
});
