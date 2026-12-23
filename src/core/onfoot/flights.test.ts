// Every flight climbs smoothly (#992), on a seeded sample: one city's every
// flight out of doors and the flights of a few of its buildings. The sweep
// (flights.sweep.test.ts) walks every flight of every seed's city.
import { describe, expect, it } from 'vitest';
import { levelsOf } from '../city/levels';
import { floorBelow } from '../collision/floor';
import { cityFlights } from '../world/structure';
import {
	expectSmoothClimb,
	flightCity,
	footWorldOf,
	indoorFlights,
	outdoorFlights
} from './flights.checks';

const layout = flightCity(7);
const world = footWorldOf(layout);

describe('every flight climbs smoothly (#992)', () => {
	it('has stairs, road ramps and tunnel mouths out of doors to walk', () => {
		const lv = cityFlights(layout);
		expect(lv.length).toBeGreaterThan(4);
		expect(layout.tunnel).toBeTruthy();
	});

	it('walks the pilot on every flight out of doors, not on its steps', () => {
		// Each step stands in the city's box set for the machines; none of them reaches the pilot.
		for (const f of cityFlights(layout)) {
			// The middle one: never the top step, which is the floor past the head.
			const s = f.steps[Math.floor(f.steps.length / 2)]!;
			const near = world.near(s.center.x, s.center.z, 0.5, -20, 40);
			expect(near.includes(s)).toBe(false);
			expect(
				near.some(
					(b) =>
						Math.abs(b.center.x - s.center.x) < 1e-6 &&
						Math.abs(b.center.y - s.center.y) < 1e-6 &&
						Math.abs(b.center.z - s.center.z) < 1e-6 &&
						Math.abs(b.half.y - s.half.y) < 1e-6
				)
			).toBe(false);
		}
	});

	it('stands them on a ramp drawn smooth, never over it (#2676)', () => {
		const { ramps } = levelsOf(layout);
		const t = layout.tunnel!;
		const smooth = [
			...ramps.filter((r) => r.kind === 'road'),
			...t.mouths.map((m) => ({ ...m, z0: t.z0, z1: t.z1, y0: t.road, y1: 0 }))
		];
		expect(smooth.length).toBeGreaterThan(2);
		for (const r of smooth) {
			const alongX = r.high[0] === 'x';
			const up = r.high[1] === '1';
			const [a, b] = alongX ? [r.x0, r.x1] : [r.z0, r.z1];
			for (let k = 1; k < 199; k++) {
				// Never on the seam of two slices, where a point is in neither.
				const at = a + ((b - a) * (k + 0.37)) / 200;
				// As render/city/build `ramp` and tunnelBuild draw it: end to end, straight.
				const drawn = r.y0 + ((r.y1 - r.y0) * (up ? at - a : b - at)) / (b - a);
				// Low on it a sidewalk may cross its foot.
				if (drawn - r.y0 < 0.3) continue;
				const x = alongX ? at : (r.x0 + r.x1) / 2,
					z = alongX ? (r.z0 + r.z1) / 2 : at;
				const floor = floorBelow(world.near(x, z, 1, drawn - 2, drawn + 2), x, drawn + 0.45, z);
				expect(Math.abs(floor - drawn), `at ${x}, ${z}`).toBeLessThan(0.045);
			}
		}
	});

	for (const w of outdoorFlights(layout))
		it(`climbs ${w.where} smoothly, up and down`, () => expectSmoothClimb(world, w));

	it('climbs a flight out of doors smoothly at a sprint', () =>
		expectSmoothClimb(world, outdoorFlights(layout)[0]!, true));

	it('climbs the flights of a few buildings smoothly, up and down', () => {
		const ids = [0, 1, 2].map((k) => Math.floor((k * layout.buildings.length) / 3));
		const inside = indoorFlights(world, ids);
		expect(inside.length).toBeGreaterThan(3);
		for (const w of inside) expectSmoothClimb(world, w);
	}, 20_000);
});
