// How big a Shock Trooper is (#4289): 6.4 m to the top of its guns, and all that goes by it.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { OPEN_GROUND } from './openGround';
import {
	scoutAt,
	scoutsApart,
	scoutShapes,
	TROOPER_ELBOW,
	TROOPER_EYE,
	TROOPER_GROUND,
	TROOPER_SCALE,
	TROOPER_SIZE,
	TROOPER_TALL,
	type Scout
} from './scout';
import { apart, at, townOf } from './scout.checks';
import { RINGS } from './land';
import { TROOPER, trooperAt } from './trooper';
import { GRAB } from './trooperGrab';
import { trooperSky } from './trooperGround';

const { world, ground } = townOf(5);
const sky = trooperSky(world);
const SAND = at(0, RINGS.sand[1] + 50);
const up = (dx: number, id: number, y = 0): Scout => {
	const s = trooperAt(world, { x: SAND.x + dx, z: SAND.z }, 0, id);
	return {
		...s,
		position: { ...s.position, y: s.position.y + y },
		trooper: { ...s.trooper!, phase: 'up', sunk: 0, sunkBefore: 0 }
	};
};

describe('a Shock Trooper’s size (#4289)', () => {
	it('is 6.4 m to the top of its guns, and a shot meets it all the way up', () => {
		expect(TROOPER_TALL).toBe(6.4);
		const s = up(0, 7);
		const [body] = scoutShapes(s);
		const top = body!.center.y + body!.half.y - s.position.y;
		expect(top).toBeCloseTo(TROOPER_TALL);
		expect(body!.center.y - body!.half.y).toBeCloseTo(s.position.y);
		expect(body!.half.x * 2).toBeCloseTo(TROOPER_SIZE.x);
	});

	it('goes by one number: each length is its own share of it', () => {
		expect(TROOPER_SCALE).toBeCloseTo(TROOPER_TALL / 6.4);
		const share = (m: number) => m / TROOPER_SCALE;
		expect(share(TROOPER.barrels.up)).toBeCloseTo(5.37);
		expect(share(TROOPER.stride)).toBeCloseTo(2);
		expect(share(GRAB.hold.up)).toBeCloseTo(3.5);
		// All of it is under the ground once it is buried, and its barrels and its eye are on it.
		expect(TROOPER.sunk.under).toBeGreaterThan(TROOPER_TALL);
		expect(TROOPER.barrels.up).toBeLessThan(TROOPER_TALL);
		expect(TROOPER.barrels.side).toBeLessThan(TROOPER_SIZE.x / 2);
		expect(TROOPER_EYE).toBeLessThan(TROOPER.barrels.up);
	});

	it('fits through nothing narrower than itself, and goes round where a Scout would not have to', () => {
		expect(TROOPER_GROUND.body * 2).toBeGreaterThan(TROOPER_SIZE.x);
		const spots = world.places.rounds;
		let longer = 0;
		for (let i = 0; i < spots.length; i += 9) {
			const [a, b] = [spots[i]!, spots[(i * 5 + 3) % spots.length]!];
			const from = sky.ground.free(a);
			const way = sky.ground.way(from, b);
			way.forEach((p, k) => {
				const q = k ? way[k - 1]! : from;
				const n = Math.max(1, Math.ceil(apart(p, q)));
				let least = Infinity;
				for (let j = 0; j <= n; j++) {
					const [x, z] = [q.x + ((p.x - q.x) * j) / n, q.z + ((p.z - q.z) * j) / n];
					for (const r of sky.ground.standing)
						least = Math.min(least, Math.max(r.x0 - x, x - r.x1, r.z0 - z, z - r.z1));
				}
				expect(least, `from ${i}`).toBeGreaterThan(TROOPER_GROUND.body - 0.01);
			});
			const long = (w: typeof way) => w.reduce((d, p, k) => d + apart(p, k ? w[k - 1]! : from), 0);
			if (long(way) > long(ground.way(from, b)) + 0.05) longer++;
		}
		expect(longer).toBeGreaterThan(0);
	});

	it('ducks under nothing lower than its guns, and steps over more than a Scout does', () => {
		expect(TROOPER_GROUND.head).toBeGreaterThan(TROOPER_TALL);
		expect(TROOPER_GROUND.climb).toBeGreaterThan(OPEN_GROUND.climb);
	});

	it('keeps further from another than a Scout does, up to its own height over it', () => {
		const settled = (all: readonly Scout[]) => {
			for (let t = 0; t < 2000 / STEP_MS; t++) all = scoutsApart(all, world, STEP_MS);
			return apart(all[0]!.position, all[1]!.position);
		};
		const scouts = settled([scoutAt(world, SAND, 0, 7), scoutAt(world, { ...SAND, x: 1 }, 0, 8)]);
		expect(settled([up(0, 7), up(1, 8)])).toBeCloseTo(scouts + 2 * TROOPER_ELBOW, 1);
		// One 5 m up is still in its guns, and one over them is clear.
		const over = (y: number) => scoutsApart([up(0, 7), up(1, 8, y)], world, STEP_MS);
		const moved = (y: number) => apart(over(y)[0]!.position, up(0, 7).position) > 1e-6;
		expect([moved(5), moved(TROOPER_TALL + 0.1)]).toEqual([true, false]);
	});
});
