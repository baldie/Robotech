/**
 * The GU-11's brass on a slope (#4491): it rolls down it under gravity, the
 * way the floor falls, slows on level ground and settles, and off an edge it
 * falls to what is below. Each floor here is the lookup main.ts hands
 * `stepCasings`: the floor's height under (x, z) for a thing at y.
 */
import { describe, expect, it } from 'vitest';
import {
	CASING,
	createCasingPool,
	ejectCasing,
	stepCasings,
	type CasingStrike,
	type FloorAt
} from './casings';

const DT = 1 / 60;
const STILL = { x: 0, y: 0, z: 0 };

/** One casing let go a hand over the floor at (x, z), straight up and no kick: it drops back where it was. */
function drop(floorAt: FloorAt, x: number, z: number) {
	const pool = createCasingPool(4);
	const floor = floorAt(x, z, 100);
	ejectCasing(pool, { x, y: floor + 0.3, z }, STILL, floor, () => 0.5);
	const c = pool.casings.find((k) => k.live)!;
	const strikes: CasingStrike[] = [];
	return {
		c,
		strikes,
		on(s: number, each: () => void = () => {}) {
			for (let i = 0; i < Math.round(s / DT); i++) {
				stepCasings(pool, DT, strikes, floorAt);
				each();
			}
		}
	};
}

/** A plane falling `grade` metres a metre along the unit `down` on plan, 20 m up at the origin. */
const plane =
	(grade: number, down: { x: number; z: number }): FloorAt =>
	(x, z) =>
		20 - grade * (x * down.x + z * down.z);

const DIRECTIONS = [
	{ x: 1, z: 0 },
	{ x: -1, z: 0 },
	{ x: 0, z: 1 },
	{ x: 0, z: -1 },
	{ x: Math.SQRT1_2, z: -Math.SQRT1_2 }
];

describe('the GU-11 brass on a slope (#4491)', () => {
	for (const grade of [1 / 6, 0.3, 0.6])
		for (const down of DIRECTIONS)
			it(`rolls down a ${grade.toFixed(2)} grade toward (${down.x.toFixed(2)}, ${down.z.toFixed(2)}), on it all the way`, () => {
				const floorAt = plane(grade, down);
				const b = drop(floorAt, 0, 0);
				b.on(0.6);
				const heard = b.strikes.length;
				b.on(2.5, () => {
					expect(b.c.y).toBeGreaterThan(floorAt(b.c.x, b.c.z, b.c.y) + CASING.radius - 0.01);
				});
				const along = b.c.x * down.x + b.c.z * down.z;
				const across = Math.abs(b.c.x * down.z - b.c.z * down.x);
				expect(along).toBeGreaterThan(1);
				expect(across).toBeLessThan(along * 0.05);
				expect(b.c.y).toBeCloseTo(floorAt(b.c.x, b.c.z, b.c.y) + CASING.radius, 2);
				// Rolling down it is quiet: it strikes nothing on the way.
				expect(b.strikes.length).toBe(heard);
			});

	it('slows on the level ground at its foot and settles there', () => {
		// Down a 0.3 grade to x = 5, level street beyond.
		const floorAt: FloorAt = (x) => (x < 5 ? (5 - x) * 0.3 : 0);
		const b = drop(floorAt, 1, 0);
		b.on(8);
		expect(b.c.resting).toBe(true);
		expect(b.c.x).toBeGreaterThan(5);
		expect(b.c.x).toBeLessThan(12);
		expect(b.c.y).toBeCloseTo(CASING.radius);
	});

	it('rolls off the low edge of a slanted roof and falls to the street below', () => {
		// A roof slanting from 6 m down to 4.8 m at its edge, x = 4; the street beyond and under it.
		const floorAt: FloorAt = (x, _z, y) => (x < 4 && y >= 3 ? 6 - 0.3 * x : 0);
		const b = drop(floorAt, 0.5, 0);
		b.on(8);
		expect(b.c.x).toBeGreaterThan(4);
		expect(b.c.resting).toBe(true);
		expect(b.c.y).toBeCloseTo(CASING.radius);
		expect(b.strikes.some((s) => s.at.y === 0)).toBe(true);
	});
});
