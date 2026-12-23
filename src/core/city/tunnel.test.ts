import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import type { FlightState } from '../flight/model';
import { defaultGuardianTuning, level } from '../guardian/guardian';
import { STEP_MS } from '../loop';
import { blocked, mindWorld } from '../mind/world';
import { bayCandidates } from '../spare/bays';
import { LAYER } from '../world/layers';
import { cityWorld, solidBoxes } from '../world/city';
import { view } from '../world/world';
import { createCityGraze } from './biome';
import { dressCity, parkedCars } from './dressing';
import { evacuate } from './evacuation';
import { macrossCity } from './levels';
import {
	boulevardOf,
	inMouth,
	mouthRects,
	RAMP_LENGTH,
	TUNNEL,
	TUNNEL_ROAD,
	tunnelFloor,
	tunnelPlan
} from './tunnel';
import { SEEDS, cities, tunnelOf, holds, t, guardian, stroll } from './tunnel.checks';

describe('the tunnel is laid under the boulevard (#671)', () => {
	it('is off by default, and switching it on moves nothing else', () => {
		const off = macrossCity(SEEDS[0]!);
		expect(off.tunnel ?? null).toBeNull();
		expect(cities[0]!.buildings).toEqual(off.buildings);
		expect(cities[0]!.streets).toEqual(off.streets);
		expect(cities[0]!.levels).toEqual(off.levels);
	});

	it('the same seed lays the same tunnel', () => {
		expect(macrossCity(SEEDS[0]!, { tunnel: true }).tunnel).toEqual(tunnelOf(0));
	});

	it('is 40 m wall to wall with 16 m clear, inside the boulevard, its ramps 1:6', () => {
		cities.forEach((city, i) => {
			const t = tunnelOf(i);
			const b = boulevardOf(city)!;
			expect(t.z1 - t.z0).toBe(TUNNEL.width);
			expect(-TUNNEL.roof - t.road).toBe(TUNNEL.clear);
			expect(t.z0 - TUNNEL.parapet).toBeGreaterThan(b.at - b.width / 2);
			expect(t.z1 + TUNNEL.parapet).toBeLessThan(b.at + b.width / 2);
			for (const m of t.mouths) {
				expect(m.x1 - m.x0).toBeCloseTo(RAMP_LENGTH, 6);
				expect(-t.road / (m.x1 - m.x0)).toBeCloseTo(1 / 6, 6);
			}
		});
	});

	it('the floor is the street, the ramp over a mouth, and the road under the roof', () => {
		const t = tunnelOf(0);
		const [w, e] = t.mouths;
		const mid = (w.portal + e.portal) / 2;
		expect(tunnelFloor(t, mid, t.z0 - 5, -10)).toBe(0);
		expect(tunnelFloor(t, mid, t.z, 5)).toBe(0);
		expect(tunnelFloor(t, mid, t.z, -10)).toBe(TUNNEL_ROAD);
		expect(tunnelFloor(t, w.x0 + 1, t.z, 5)).toBeCloseTo(0, 6);
		expect(tunnelFloor(t, w.portal - 0.5, t.z, 5)).toBeLessThan(TUNNEL_ROAD + 0.3);
		expect(tunnelFloor(t, (w.x0 + w.x1) / 2, t.z, 5)).toBeCloseTo(TUNNEL_ROAD / 2, 0);
	});
});

describe('the hold stays sealed round the tunnel (#295)', () => {
	const city = cities[0]!;
	const t = tunnelOf(0);
	const world = cityWorld(city);
	const floor = view(world, LAYER.HOLD | LAYER.STRUCTURE);
	const solid = solidBoxes(world);
	const plan = tunnelPlan(t);

	it('under the street everywhere but the tunnel is solid', () => {
		for (let x = -1150; x <= 1150; x += 50)
			for (let z = -650; z <= 650; z += 50) {
				if (x > plan.x0 - 1 && x < plan.x1 + 1 && z > plan.z0 - 1 && z < plan.z1 + 1) continue;
				for (const y of [-1, -10, -30])
					expect(
						floor.some((b) => holds(b, x, y, z)),
						`${x}, ${y}, ${z}`
					).toBe(true);
			}
	});

	it('the tunnel is air from its road to its roof, and the roof is solid over it', () => {
		const [w, e] = t.mouths;
		for (let x = w.portal + 5; x < e.portal; x += 97) {
			for (const z of [t.z0 + TUNNEL.walkway + 1, t.z, t.z1 - TUNNEL.walkway - 1])
				for (const y of [TUNNEL_ROAD + 0.5, -8, -2.5])
					expect(solid.some((b) => holds(b, x, y, z))).toBe(false);
			expect(solid.some((b) => holds(b, x, -1, t.z))).toBe(true);
			expect(solid.some((b) => holds(b, x, TUNNEL_ROAD - 1, t.z))).toBe(true);
		}
	});

	it('the safety net keeps a craft in the tunnel where it is, and one under the street goes back up', () => {
		const [w, e] = t.mouths;
		const inside = { x: (w.portal + e.portal) / 2, y: -10, z: t.z };
		expect(world.bounds.clamp(inside, 5)).toBe(inside);
		const under = { x: 0, y: -10, z: t.z1 + 100 };
		expect(world.bounds.clamp(under, 5).y).toBeGreaterThanOrEqual(5);
	});

	it('a fighter flies the length of the tunnel without being lifted through the street', () => {
		const graze = createCityGraze(city, defaultGrazeTuning);
		const [w, e] = t.mouths;
		let st: FlightState = {
			position: { x: w.portal + 20, y: -10, z: t.z - 6 },
			orientation: level(Math.PI / 2),
			speed: 120
		};
		for (let x = st.position.x; x < e.portal - 20; x += 2) {
			const next = { ...st, position: { ...st.position, x: x + 2 } };
			st = graze(st, next, STEP_MS).state;
			expect(st.position.y).toBeLessThan(-TUNNEL.roof);
		}
		expect(st.position.x).toBeGreaterThan(e.portal - 30);
	});
});

describe('the street over the mouths is clear (#671)', () => {
	cities.forEach((city, i) => {
		const t = tunnelOf(i);
		const over = (p: { x: number; y: number; z: number }) =>
			p.y > -1 &&
			p.y < 1 &&
			mouthRects(t).some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1);

		it(`seed ${city.seed}: no prop, car or thing left over a mouth's trench`, () => {
			expect(city.props.filter(over)).toEqual([]);
			expect(parkedCars(city).filter(over)).toEqual([]);
			const placed = dressCity(city, { lowPower: true });
			expect(placed.filter(over)).toEqual([]);
			const ev = evacuate(city, { lowPower: true }, placed);
			expect(ev.cars.filter((c) => inMouth(t, c.x, c.z))).toEqual([]);
		});

		it(`seed ${city.seed}: a few stopped cars in the tunnel's lanes, never at a portal`, () => {
			const inside = parkedCars(city).filter((c) => c.y === t.road);
			expect(inside.length).toBeGreaterThan(1);
			for (const c of inside) {
				expect(c.z).toBeGreaterThan(t.z0 + TUNNEL.walkway);
				expect(c.z).toBeLessThan(t.z1 - TUNNEL.walkway);
				expect(c.x).toBeGreaterThan(t.mouths[0].portal + 30);
				expect(c.x).toBeLessThan(t.mouths[1].portal - 30);
			}
		});

		it(`seed ${city.seed}: no spare's bay over the tunnel, and the Regult cannot step into a mouth`, () => {
			const plan = tunnelPlan(t);
			for (const b of bayCandidates(city))
				expect(
					b.x > plan.x0 - 20 && b.x < plan.x1 + 20 && b.z > plan.z0 - 20 && b.z < plan.z1 + 20
				).toBe(false);
			const mind = mindWorld(city, false);
			for (const m of t.mouths) expect(blocked(mind, (m.x0 + m.x1) / 2, t.z, 0, 8, 3)).toBe(true);
		});
	});
});

describe('every form walks down a mouth (#671)', () => {
	const G = { ...defaultGuardianTuning };
	const w = t.mouths[0];
	const start = (foot: number): FlightState => ({
		position: { x: w.x0 - 6, y: foot, z: t.z - 10 },
		orientation: level(Math.PI / 2),
		speed: 0
	});

	it('Guardian goes down the ramp and on under the roof without sinking or floating', () => {
		const out = stroll(G, guardian(), start(G.footHeight), 60, (c) => c.position.x > w.portal + 30);
		expect(out.craft.position.x).toBeGreaterThan(w.portal + 30);
		expect(out.craft.position.y - out.foot).toBeCloseTo(TUNNEL_ROAD, 1);
		expect(out.m.grounded).toBe(true);
		// A riser's height at most, as on the levels' ramps (#297).
		expect(out.worst).toBeLessThanOrEqual(TUNNEL.riser + 0.05);
	});
});
