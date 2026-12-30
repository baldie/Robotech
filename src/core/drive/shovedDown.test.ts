// A car shoved on a slope or off a ledge goes down to the ground (#2881): it
// used to keep the height it was struck at and hang in the air, its solid box
// with it. On the real city's road ramps, by `slideCars` and by `stepRun`.
import { describe, expect, it } from 'vitest';
import { levelsOf, type Ramp } from '../city/levels';
import { floorBelow } from '../collision/floor';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import { stepRun, type Run } from '../run';
import {
	boardCar,
	carBox,
	carsWorld,
	DRIVE,
	parkCar,
	type MovedCar,
	type ParkedCar
} from './drive';
import { slideCars, sliding } from './impact';
import { kit, rules, seated, sim, still } from './lostWithCar.checks';

const world = rules.foot!.world;
const ramps = levelsOf(sim.layout).ramps.filter((r): r is Ramp => r.kind === 'road');
const small = kit.cars.filter((c) => c.cls === 'car');
const van = kit.cars.find((c) => c.cls === 'van')!;

/** The way down a ramp, its heading, and the point `t` of the way down its middle (0 its top end). */
function slope(r: Ramp) {
	const alongX = r.high === 'x0' || r.high === 'x1';
	const down = r.high === 'x0' || r.high === 'z0' ? 1 : -1;
	const dir = alongX ? { x: down, z: 0 } : { x: 0, z: down };
	const len = alongX ? r.x1 - r.x0 : r.z1 - r.z0;
	const at = (t: number) => ({
		x: (r.x0 + r.x1) / 2 + dir.x * (t - 0.5) * len,
		z: (r.z0 + r.z1) / 2 + dir.z * (t - 0.5) * len
	});
	return { dir, len, at, heading: Math.atan2(dir.x, dir.z) };
}

/** The ground under (x, z), read from just over `y`, however far down. */
const floorAt = (w: FootSurroundings, x: number, y: number, z: number) =>
	floorBelow(w.near(x, z, 3, y - 30, y + 3), x, y + DRIVE.kerb, z);

/** `car` left standing on the ramp, `t` of the way down it, nose downhill. */
function standing(car: ParkedCar, r: Ramp, t: number): MovedCar {
	const s = slope(r);
	const p = s.at(t);
	const y = floorAt(world, p.x, Math.max(r.y0, r.y1), p.z);
	return { id: car.id, ...p, y, heading: s.heading, health: 7, dead: false };
}

/** Slid until it rests (or 20 s): the car then, and the steps it took. */
function slid(start: MovedCar, cars: readonly ParkedCar[], w: FootSurroundings) {
	let moved: readonly MovedCar[] = [start];
	let ticks = 0;
	for (; ticks < 1200 && sliding(moved); ticks++) moved = slideCars(moved, cars, w, null, STEP_MS)!;
	return { car: moved[0]!, ticks };
}

describe('a car shoved down a road ramp stays on the road (#2881)', () => {
	it('the seed has a road ramp', () => expect(ramps.length).toBeGreaterThan(0));

	for (const [name, car] of [
		['small car', small[0]!],
		['van', van]
	] as const)
		for (const speed of [5, 12])
			it(`a ${name} at ${speed} m/s: it rests on the slope, and so does its solid box`, () => {
				const r = ramps[0]!;
				const { dir } = slope(r);
				const from = standing(car, r, 0.3);
				const { car: end, ticks } = slid(
					{ ...from, vx: dir.x * speed, vz: dir.z * speed },
					kit.cars,
					world
				);
				expect(ticks).toBeLessThan(1200);
				const ground = floorAt(world, end.x, end.y, end.z);
				expect(from.y - ground, 'it went downhill').toBeGreaterThan(0.2);
				expect(end.y).toBeCloseTo(ground, 3);
				// At rest for good: nothing of the fall left on its record.
				expect(end).not.toHaveProperty('vx');
				expect(end).not.toHaveProperty('vy');
				// The solid box others meet stands on the same ground.
				const own = carBox(car, end);
				const met = carsWorld(world, kit.cars, [end])
					.near(end.x, end.z, 1, ground - 1, ground + 3)
					.find((b) => Math.abs(b.center.x - end.x) < 1e-6 && Math.abs(b.center.z - end.z) < 1e-6)!;
				expect(met).toEqual(own);
				expect(met.center.y - met.half.y).toBeCloseTo(ground, 3);
			});

	it('shoved uphill it climbs, never into the road', () => {
		const r = ramps[0]!;
		const { dir } = slope(r);
		const from = standing(van, r, 0.6);
		const up = { vx: -dir.x * 9, vz: -dir.z * 9 };
		const { car: end } = slid({ ...from, ...up }, kit.cars, world);
		const gone = (from.x - end.x) * dir.x + (from.z - end.z) * dir.z;
		// As far as the skid takes it on the level: v²/2a, the slope no wall to its nose.
		expect(gone).toBeGreaterThan(((9 * 9) / (2 * DRIVE.impacts.friction)) * 0.9);
		expect(end.y - from.y).toBeGreaterThan(0.5);
		expect(end.y).toBeCloseTo(floorAt(world, end.x, end.y, end.z), 3);
	});

	it('by the run: a driven car rams one left on the ramp', () => {
		const r = ramps[0]!;
		const { dir, heading, len } = slope(r);
		const [struck, rammer] = [small[0]!, small[1]!];
		const left = standing(struck, r, 0.35);
		const behind = standing(rammer, r, 0.35 - 6 / len);
		const start = seated('driver');
		let run: Run = {
			...start,
			cars: [left],
			drive: {
				...boardCar({ car: rammer, runs: true }, undefined),
				x: behind.x,
				y: behind.y,
				z: behind.z,
				heading,
				vx: dir.x * 19,
				vz: dir.z * 19
			}
		};
		let shoved = false;
		for (let i = 0; i < 600; i++) {
			run = stepRun(run, still, rules).run;
			shoved ||= sliding(run.cars);
		}
		expect(shoved, 'it was shoved').toBe(true);
		const end = run.cars!.find((c) => c.id === struck.id)!;
		expect(sliding([end])).toBe(false);
		const ground = floorAt(world, end.x, end.y, end.z);
		expect(left.y - ground, 'it went downhill').toBeGreaterThan(0.5);
		expect(end.y).toBeCloseTo(ground, 3);
	});
});

describe('a car shoved off a ledge falls (#2881)', () => {
	const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
	/** A deck 8 m up, its edge at z 0. */
	const deck: Box = box({ x: 0, y: 7.5, z: -50 }, { x: 50, y: 0.5, z: 50 });
	// As the foot world cuts it: only what reaches the heights asked for.
	const w: FootSurroundings = {
		near: (_x, _z, _r, y0, y1) =>
			[street, deck].filter((b) => b.center.y + b.half.y >= y0 && b.center.y - b.half.y <= y1)
	};
	const car = small[0]!;
	const edge: MovedCar = { id: car.id, x: 0, y: 8, z: -2, heading: 0, health: 3, dead: false };

	it('down over some steps, not in one, and lands on the street', () => {
		let moved: readonly MovedCar[] = [{ ...edge, vz: 8 }];
		const ys: number[] = [];
		for (let i = 0; i < 600 && sliding(moved); i++) {
			moved = slideCars(moved, kit.cars, w, null, STEP_MS)!;
			ys.push(moved[0]!.y);
		}
		expect(sliding(moved)).toBe(false);
		expect(moved[0]!.y).toBe(0);
		expect(ys.filter((y) => y > 0 && y < 8).length).toBeGreaterThan(20);
		expect(Math.min(...ys)).toBe(0);
	});

	it('its slide over in the air, it still comes down', () => {
		const moved = slid({ ...edge, z: 3, vz: 0.1 }, kit.cars, w);
		expect(moved.car).toMatchObject({ y: 0 });
		expect(moved.car).not.toHaveProperty('vy');
	});

	it('parked in mid-air (rising, at apex, or falling), it keeps falling to the street (#3777)', () => {
		const base = boardCar({ car, runs: true }, undefined);
		for (const vy of [-10, 0, DRIVE.gravity * (STEP_MS / 1000), 1.5]) {
			const parked = parkCar({ ...base, x: 0, y: 8, z: 3, air: true, vy });
			expect(parked.vy, `vy=${vy}`).toBe(vy);
			const end = slid(parked, kit.cars, w);
			expect(end.car.y, `vy=${vy}`).toBe(0);
			expect(end.car, `vy=${vy}`).not.toHaveProperty('vy');
		}
		// Grounded cars stay at rest with no vy, and driven cars are never slid.
		expect(parkCar({ ...base, x: 0, y: 0, z: 3 })).not.toHaveProperty('vy');
		const driven: MovedCar = { ...edge, z: 3, vy: -5, drivenBy: 'ada' };
		expect(sliding([driven])).toBe(false);
	});
});
