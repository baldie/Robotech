import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import type { Placement } from '../city/dressing';
import { ROOF_CAR_TOP } from '../city/roofCar';
import { createPilot, PILOT, type FootIntent } from '../onfoot/pilot';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import {
	boardCar,
	boosted,
	carOffer,
	carsWorld,
	classOf,
	DRIVE,
	drivableCars,
	DRIVER_SIDE,
	engineOn,
	seatSide,
	seatSpot,
	forwardSpeed,
	hitCar,
	leaveCar,
	parkCar,
	seatedPilot,
	STILL,
	stepDrive,
	withMoved,
	withoutCars,
	type Drive
} from './drive';
import { GAS } from './gasButton.checks';

const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const open: FootSurroundings = { near: () => [street] };
const car = (item: Placement['item'], x: number, z: number, yaw = 0): Placement => ({
	item,
	x,
	y: 0,
	z,
	yaw,
	scale: 1,
	prop: 0
});
const cars = drivableCars([
	car('rivercars/hatch', 0, 0),
	car('rivercars/van', 20, 0),
	car('rivercars/sedan.open', 40, 0),
	// A far hull and a knocked-over cart are never driven.
	car('rivercars/hatch.far', 60, 0),
	{ ...car('rivercars/ev', 80, 0), tip: 1.2 }
]);
const whole = () => 'whole' as const;
const gas = GAS;
const drive = (d: Drive, intent: FootIntent, steps: number, world = open) => {
	for (let i = 0; i < steps; i++) d = stepDrive(d, cars[d.id]!, intent, world, STEP_MS).drive;
	return d;
};

describe('drivable cars (#810)', () => {
	it('lists the street cars by id, each kind with its own handling', () => {
		expect(cars.map((c) => c.cls)).toEqual(['car', 'van', 'sedan']);
		expect(cars.map((c) => c.id)).toEqual([0, 1, 2]);
		expect(classOf('rivercars/taxi')).toBe('sedan');
		const { car: quick, van } = DRIVE.classes;
		expect(van.top).toBeLessThan(quick.top);
		expect(van.health).toBeGreaterThan(quick.health);
		// Much slower than the Veritech in any mode (Guardian walks at 26 m/s), quicker than running.
		// The Cyclone is quicker than any (#2894, core/earth/cyclone.test).
		for (const k of Object.values(DRIVE.classes).filter((c) => !c.bike)) {
			expect(k.top).toBeLessThan(26);
			expect(k.top).toBeGreaterThan(PILOT.sprint);
		}
	});

	it('offers the car beside the pilot, and a dented one that will not start', () => {
		const beside = createPilot({ x: 2, y: 0, z: 0 }, 0);
		expect(carOffer(cars, [], whole, beside)).toMatchObject({ car: { id: 0 }, runs: true });
		expect(carOffer(cars, [], () => 'dented', beside)).toMatchObject({ runs: false });
		expect(carOffer(cars, [], () => 'gone', beside)).toBeNull();
		expect(carOffer(cars, [], whole, createPilot({ x: 10, y: 0, z: 0 }, 0))).toBeNull();
		// Not from a roof above it.
		expect(carOffer(cars, [], whole, createPilot({ x: 2, y: 4, z: 0 }, 0))).toBeNull();
	});

	it('drives forward, quicker in the small car than the van, and brakes into reverse', () => {
		const pilot = createPilot({ x: -2, y: 0, z: 0 }, 0);
		const hatch = boardCar(carOffer(cars, [], whole, pilot)!, []);
		const van = boardCar({ car: cars[1]!, runs: true }, []);
		const h = drive(hatch, gas, 120);
		const v = drive(van, gas, 120);
		expect(h.z).toBeGreaterThan(v.z - 20);
		expect(forwardSpeed(h)).toBeGreaterThan(forwardSpeed(v));
		expect(forwardSpeed(h)).toBeLessThanOrEqual(boosted(DRIVE.classes.car, 1).top + 1e-9);
		const back = drive(h, { ...STILL, forward: -1 }, 240);
		expect(forwardSpeed(back)).toBeLessThan(0);
	});

	it('turns only while rolling, and slides a little out of a hard turn', () => {
		const d = boardCar({ car: cars[0]!, runs: true }, []);
		expect(drive(d, { ...STILL, right: 1 }, 60).heading).toBeCloseTo(0, 6);
		const fast = drive(d, gas, 120);
		const turned = drive(fast, { ...gas, right: 1 }, 30);
		expect(turned.heading).toBeGreaterThan(0.5);
		const slide = stepDrive(turned, cars[0]!, { ...gas, right: 1 }, open, STEP_MS).event.slide;
		expect(slide).toBeGreaterThan(0.1);
	});

	it('is pushed along a wall and slowed, never stopped dead, and a hard hit hurts it', () => {
		const wall: Box = box({ x: 0, y: 2, z: 30 }, { x: 50, y: 2, z: 0.5 });
		const walled: FootSurroundings = { near: () => [street, wall] };
		const d = boardCar({ car: cars[0]!, runs: true }, []);
		const fast = drive(d, gas, 150);
		let into = { ...fast, heading: 0.4 };
		let bumped = 0;
		for (let i = 0; i < 120; i++) {
			const s = stepDrive(into, cars[0]!, gas, walled, STEP_MS);
			into = s.drive;
			bumped = Math.max(bumped, s.event.bump ?? 0);
		}
		expect(into.z).toBeLessThan(30);
		expect(bumped).toBeGreaterThan(0);
		// Nose into it, it still scrapes along the wall's face rather than sticking.
		expect(into.x).toBeGreaterThan(fast.x + 3);
		expect(Math.hypot(into.vx, into.vz)).toBeGreaterThan(0.5);
	});

	it('dies after a few hits, takes no throttle, and coasts to a stop', () => {
		let d = drive(boardCar({ car: cars[0]!, runs: true }, []), gas, 120);
		let died = false;
		for (let i = 0; i < DRIVE.classes.car.health; i++) {
			const s = hitCar(d);
			d = s.drive;
			died ||= s.died;
		}
		expect(died).toBe(true);
		expect(d.dead).toBe(true);
		const coasting = drive(d, gas, 30);
		expect(forwardSpeed(coasting)).toBeLessThan(forwardSpeed(d));
		expect(forwardSpeed(drive(d, gas, 600))).toBe(0);
	});

	it('a dented car takes the pilot but never moves', () => {
		const d = boardCar({ car: cars[0]!, runs: false }, []);
		expect(d.dead).toBe(true);
		expect(drive(d, gas, 120).z).toBeCloseTo(0, 6);
	});

	it('seats the pilot in the car, the look on its nose (#1496)', () => {
		const pilot = createPilot({ x: 2, y: 0, z: 0 }, 1);
		const d = { ...boardCar({ car: cars[0]!, runs: true }, []), heading: 1 };
		let seated = pilot;
		for (let i = 0; i < 120; i++) seated = seatedPilot(seated, d, STILL);
		expect(seated.position).toEqual({ x: d.x, y: d.y, z: d.z });
		expect(seated.yaw).toBeCloseTo(1, 6);
	});

	it('lets the pilot out beside it and keeps the car where it was left', () => {
		const d = drive(boardCar({ car: cars[0]!, runs: true }, []), gas, 60);
		const out = leaveCar(d, cars[0]!, open, PILOT)!;
		expect(out).not.toBeNull();
		expect(Math.hypot(out.position.x - d.x, out.position.z - d.z)).toBeGreaterThan(cars[0]!.hw);
		const moved = withMoved([], parkCar(d));
		expect(moved).toEqual([expect.objectContaining({ id: 0, z: d.z })]);
		// Offered again where it now stands, not where it was parked.
		const by = createPilot(out.position, 0);
		expect(carOffer(cars, moved, () => 'gone', by)).toMatchObject({ car: { id: 0 }, runs: true });
		expect(carOffer(cars, moved, whole, createPilot({ x: 2, y: 0, z: 0 }, 0))).toBeNull();
	});

	it('takes a moved car’s own box off the street where it was parked', () => {
		const own: Box = box({ x: 0, y: 0.75, z: 0 }, { x: 1.04, y: 0.75, z: 2.02 });
		const world = withoutCars({ near: () => [street, own] }, [cars[0]!]);
		expect(world.near(0, 0, 5, -1, 3)).toEqual([street]);
		const d = drive(boardCar({ car: cars[0]!, runs: true }, []), STILL, 10, world);
		expect(d.x).toBeCloseTo(0, 6);
	});

	it('a moved car is gone from its spot and solid where it was left, to the pilot and to the car driven', () => {
		const own = box(
			{ x: 0, y: cars[0]!.h / 2, z: 0 },
			{ x: cars[0]!.hw, y: cars[0]!.h / 2, z: cars[0]!.hd }
		);
		const base: FootSurroundings = { near: () => [street, own] };
		const left = { id: 0, x: 0, y: 0, z: 30, heading: Math.PI / 2, health: 3, dead: false };
		const world = carsWorld(base, cars, [left]);
		// Its spot is clear; where it stands now, a box turned to its heading.
		expect(world.near(0, 0, 3, -1, 3)).toEqual([street]);
		const there = world.near(0, 30, 3, -1, 3);
		expect(there).toHaveLength(2);
		expect(there[1]!.center).toEqual({ x: 0, y: cars[0]!.h / 2, z: 30 });
		// Far off, it is not near.
		expect(world.near(100, 100, 3, -1, 3)).toEqual([street]);
		// The car being driven is in nobody's way, at its spot or where it was left.
		expect(carsWorld(base, cars, [left], 0).near(0, 30, 3, -1, 3)).toEqual([street]);
		expect(carsWorld(base, cars, [], 0).near(0, 0, 3, -1, 3)).toEqual([street]);
		// Driving the van into the left hatch: it is pushed off, not through.
		const van = { ...boardCar({ car: cars[1]!, runs: true }, []), x: 0, z: 18 };
		const d = drive(van, gas, 120, carsWorld(open, cars, [left], 1));
		expect(d.z).toBeLessThan(30 - cars[1]!.hd);
	});

	it('says when it pulls away and when it brakes hard, for the ear', () => {
		const d = boardCar({ car: cars[0]!, runs: true }, []);
		const events = [];
		let now = d;
		for (let i = 0; i < 60; i++) {
			const step = stepDrive(now, cars[0]!, gas, open, STEP_MS);
			events.push(step.event);
			now = step.drive;
		}
		// One rev, as it passes a walking pace; none after, the throttle still held.
		expect(events.filter((e) => e.rev)).toHaveLength(1);
		expect(events.some((e) => e.brake)).toBe(false);
		const fast = forwardSpeed(now);
		const braked = stepDrive(now, cars[0]!, { ...STILL, forward: -1 }, open, STEP_MS).event;
		expect(braked.brake).toBeCloseTo(fast, 5);
		expect(braked.rev).toBeUndefined();
		// A dead car neither revs nor brakes: the stick does nothing.
		const dead = { ...d, dead: true };
		const e = stepDrive(dead, cars[0]!, gas, open, STEP_MS).event;
		expect(e.rev).toBeUndefined();
	});

	it('seats the pilot on the side they got in, and only the driver starts it (#1333)', () => {
		// cars[0] faces +z: its right is +x, its left (the driver's, DRIVER_SIDE) -x.
		expect(DRIVER_SIDE).toBe(-1);
		const left = createPilot({ x: -1.6, y: 0, z: 0 }, 0);
		const right = createPilot({ x: 1.6, y: 0, z: 0 }, 0);
		expect(carOffer(cars, [], whole, left)).toMatchObject({ seat: 'driver' });
		expect(carOffer(cars, [], whole, right)).toMatchObject({ seat: 'passenger' });
		// Turned half round, its left is +x.
		expect(seatSide({ x: 0, z: 0, heading: Math.PI }, 1.6, 0)).toBe('driver');
		const driver = boardCar(carOffer(cars, [], whole, left)!, []);
		const passenger = boardCar(carOffer(cars, [], whole, right)!, []);
		expect(driver.seat).toBe('driver');
		expect(passenger.seat).toBe('passenger');
		expect(engineOn(driver)).toBe(true);
		expect(engineOn(passenger)).toBe(false);
		expect(Math.abs(drive(driver, gas, 60).z)).toBeGreaterThan(3);
		const sat = drive(passenger, { ...gas, right: 1 }, 60);
		expect([sat.x, sat.z, sat.heading]).toEqual([0, 0, 0]);
		// Each seat on its own side of the car, inside it.
		const d = seatSpot(cars[0]!, 'driver');
		const p = seatSpot(cars[0]!, 'passenger');
		expect(d.right).toBeLessThan(0);
		expect(p.right).toBe(-d.right);
		expect(Math.abs(d.right)).toBeLessThan(cars[0]!.hw);
		// Out on the seat's own side.
		const outP = leaveCar(passenger, cars[0]!, open, PILOT)!;
		const outD = leaveCar(driver, cars[0]!, open, PILOT)!;
		expect(outP.position.x).toBeGreaterThan(0);
		expect(outD.position.x).toBeLessThan(0);
	});

	it('shuts an open door on the way in (#1333)', () => {
		const sedan = cars[2]!;
		expect(sedan.doorOpen).toBe(true);
		expect(cars[0]!.doorOpen).toBe(false);
		const d = boardCar({ car: sedan, runs: true }, []);
		expect(d.doorOpen).toBe(false);
		expect(parkCar(d).doorOpen).toBe(false);
	});

	it('says how hard the engine pulls (#1334): the throttle while it gains speed, never braking, at top or dead', () => {
		const d = boardCar({ car: cars[0]!, runs: true }, []);
		expect(d.gas).toBe(0);
		// Pulling away on the button; backing up on half a stick.
		const off = stepDrive(d, cars[0]!, gas, open, STEP_MS).drive;
		expect(off.gas).toBe(1);
		expect(stepDrive(d, cars[0]!, { ...STILL, forward: -0.5 }, open, STEP_MS).drive.gas).toBe(0.5);
		// Coasting: none.
		expect(stepDrive(off, cars[0]!, STILL, open, STEP_MS).drive.gas).toBe(0);
		// Braking against the roll: none, though the stick is hard over.
		const fast = drive(d, gas, 60);
		expect(fast.gas).toBe(1);
		expect(stepDrive(fast, cars[0]!, { ...STILL, forward: -1 }, open, STEP_MS).drive.gas).toBe(0);
		// At its top speed: no more pull.
		const top = drive(d, gas, 60 * 12);
		expect(forwardSpeed(top)).toBeCloseTo(boosted(DRIVE.classes.car, 1).top, 3);
		expect(top.gas).toBe(0);
		// Backing up from a stop pulls too.
		expect(stepDrive(d, cars[0]!, { ...STILL, forward: -1 }, open, STEP_MS).drive.gas).toBe(1);
		// A dead car never pulls.
		expect(stepDrive({ ...d, dead: true }, cars[0]!, gas, open, STEP_MS).drive.gas).toBe(0);
	});

	it('tops out 20% faster in every class and retains the roof car’s 25% advantage (#2199)', () => {
		const expected = { car: 24, sedan: 21.6, van: 16.8, cyclone: 34 } as const;
		const longRoad: FootSurroundings = {
			near: () => [box({ x: 0, y: -1, z: 0 }, { x: 4000, y: 1, z: 4000 })]
		};
		const topOf = (car: (typeof cars)[number]) => {
			let d = boardCar({ car, runs: true }, []);
			for (let i = 0; i < 60 * 15; i++) d = stepDrive(d, car, gas, longRoad, STEP_MS).drive;
			return forwardSpeed(d);
		};
		for (const car of cars) {
			expect(DRIVE.classes[car.cls].top).toBeCloseTo(expected[car.cls], 5);
			// The button takes it on to its flat-out speed (#3294): a quarter over.
			expect(topOf(car)).toBeCloseTo(expected[car.cls] * DRIVE.boost.top, 2);
		}
		for (const car of cars.filter((c) => c.cls !== 'van')) {
			const roof = { ...car, topScale: ROOF_CAR_TOP };
			const top = topOf(roof);
			expect(top).toBeCloseTo(expected[car.cls] * DRIVE.boost.top * ROOF_CAR_TOP, 2);
			expect(top / topOf(car)).toBeCloseTo(ROOF_CAR_TOP, 3);
		}
	});
});
