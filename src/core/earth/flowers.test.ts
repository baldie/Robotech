// The Flowers of Life (#3227): where the Earth town's patches grow, and how one
// torn grows back. Pulling them is flowerPull.test, and what it brings flowerTear.test.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { reachOf } from '../collision/reach';
import { atFlowers, crying, FLOWERS, grown, PATCH, patchBoxes, ripeFlowers } from './flowers';
import { checkFlowers, patches, sim } from './flowers.checks';
import { dataOf } from './scout.checks';

describe('where the Flowers of Life grow (#3227)', () => {
	it('three to a town: up through the main street, in a yard and in the ruins, in nobody’s way', () => {
		for (const seed of [1, 5, 42]) checkFlowers(seed);
	});

	it('moves nothing else in the town', () => {
		const data = dataOf(5, '&flowers=off');
		const bare = citySim(data.search, 5, { lowPower: false, graze: data.graze }).layout;
		const { flowers, ...rest } = sim.layout;
		expect(flowers ?? []).toHaveLength(3);
		expect(bare).toEqual(rest);
	});

	it('stands on upright stalks, 2 to 3 m tall, that a pilot can stand behind', () => {
		expect(patches).toHaveLength(3);
		for (const p of patches) {
			expect(p.stalks.length).toBeGreaterThan(3);
			const tops = patchBoxes(p).map((b) => b.center.y + b.half.y);
			for (const [k, s] of p.stalks.entries()) {
				expect(tops[k]).toBeCloseTo(s.tall);
				expect(s.tall).toBeGreaterThanOrEqual(2);
				expect(s.tall).toBeLessThanOrEqual(3);
			}
			for (const b of patchBoxes(p)) {
				expect(b.center.y - b.half.y).toBeCloseTo(0);
				const r = reachOf(b);
				expect(Math.hypot(b.center.x - p.x, b.center.z - p.z) + r.x).toBeLessThan(PATCH.spread);
			}
		}
	});

	it('knows a spot among its vines from one beside them', () => {
		const p = { kind: 'yard' as const, x: 10, z: -4, seed: 0.5, stalks: [] };
		const by = (dx: number, more = 0) => atFlowers([p], p.x + dx, p.z, more);
		expect([by(0), by(1), by(4), by(4, 3)]).toEqual([true, true, false, true]);
		expect(atFlowers(undefined, 0, 0)).toBe(false);
	});
});

describe('a torn one (#3227)', () => {
	const torn = { torn: [null, 60_000] };

	it('grows back over about five minutes, the others ripe all along', () => {
		const at = (ms: number) => grown(torn, 1, 60_000 + ms);
		expect([at(0), at(150_000), at(300_000), at(900_000)]).toEqual([0, 0.5, 1, 1]);
		expect([grown(torn, 0, 0), grown(ripeFlowers(3), 2, 0), grown(undefined, 0, 0)]).toEqual([
			1, 1, 1
		]);
	});

	it('calls for about ten seconds, a decoy’s time', () => {
		const at = (ms: number) => crying(torn, 1, 60_000 + ms);
		expect([at(0), at(9900), at(10_100)]).toEqual([true, true, false]);
		expect(crying(torn, 0, 60_000)).toBe(false);
	});

	it('is felt from anywhere in town, further than an engine', () => {
		expect(FLOWERS.reach).toBeGreaterThan(2 * 260);
	});
});
