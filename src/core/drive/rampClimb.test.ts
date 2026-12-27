import { describe, expect, it } from 'vitest';
import { levelsOf, type Ramp } from '../city/levels';
import { citySim } from '../city/simCity';
import { simFootWorld } from '../city/simFoot';
import { defaultGrazeTuning as GRAZE } from '../collision/graze';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import { DRIVE, stepDrive, type Drive } from './drive';
import { driveFence, fenceWorld } from './fence';
import { crawl, GAS } from './gasButton.checks';

/**
 * Up and down the city's 1:6 ramps (#2410): the tunnel's mouths and the
 * terraces' road ramps. A long car's nose reaches further up the slope than a
 * kerb over the floor under its middle; read against that floor, the pilot's
 * walk surface ahead was a wall every few metres, and a sedan at full throttle
 * was wrecked before the top. Each end of the body reads its own floor now.
 */
const search = '?biome=city&cityseed=5';
const sim = citySim(search, 5, { lowPower: true, graze: GRAZE });
const world = simFootWorld(sim, search, true);
const fence = fenceWorld(driveFence(sim.layout));
const t = sim.layout.tunnel!;

// The longest of River City's cars (rivercars, as drive `drivableCars` sizes them): the classic, the sedan and the van.
const CARS = {
	classic: { cls: 'car', hw: 0.99, hd: 2.25, h: 1.47 },
	sedan: { cls: 'sedan', hw: 1.04, hd: 2.4, h: 1.47 },
	van: { cls: 'van', hw: 1.19, hd: 2.52, h: 2.04 }
} as const;
type Car = (typeof CARS)[keyof typeof CARS];

const parked = (car: Car, x: number, y: number, z: number, heading: number, speed = 0): Drive => ({
	id: 0,
	cls: car.cls,
	x,
	y,
	z,
	heading,
	health: DRIVE.classes[car.cls].health,
	dead: false,
	vx: speed * Math.sin(heading),
	vz: speed * Math.cos(heading),
	vy: 0,
	steer: 0,
	seat: 'driver',
	roll: 0,
	pitch: 0,
	gas: 0,
	boost: 0
});

/** Drives `ticks` steps, the button held (`gas` 1) or feathered to that share of the car's own top, counting the bumps; stops once `done`. */
function drive(
	d: Drive,
	car: Car,
	gas: number,
	ticks: number,
	done: (d: Drive) => boolean,
	w: FootSurroundings = world
) {
	let bumps = 0;
	for (let i = 0; i < ticks && !done(d); i++) {
		const r = stepDrive(
			d,
			car,
			gas < 1 ? crawl(d, gas * DRIVE.classes[car.cls].top) : GAS,
			w,
			STEP_MS,
			DRIVE,
			fence
		);
		d = r.drive;
		if (r.event.bump) bumps++;
	}
	return { d, bumps };
}

describe('a car up and down the tunnel’s ramp (#2410)', () => {
	const m = t.mouths[0]!;
	// Which way along x is up the ramp, toward the street.
	const up = m.high === 'x0' ? -1 : 1;
	const headUp = Math.atan2(up, 0);
	const mid = (t.z0 + t.z1) / 2;
	const top = m.high === 'x0' ? m.x0 : m.x1;

	for (const [name, car] of Object.entries(CARS))
		for (const gas of [0.4, 0.7, 1])
			it(`climbs it whole in the ${name} at ${gas} throttle, and drives back down`, () => {
				const start = parked(car, m.portal - up * 40, t.road, mid + 6, headUp);
				const climb = drive(start, car, gas, 60 * 30, (d) => up * (d.x - top) > 15);
				expect(climb.d.y).toBeCloseTo(0, 1);
				expect(climb.bumps).toBe(0);
				expect(climb.d.health).toBe(DRIVE.classes[car.cls].health);
				const back = parked(car, top + up * 15, 0, mid - 6, headUp + Math.PI);
				const down = drive(back, car, gas, 60 * 30, (d) => up * (m.portal - d.x) > 20);
				expect(down.d.y).toBeCloseTo(t.road, 1);
				expect(down.bumps).toBe(0);
				expect(down.d.health).toBe(DRIVE.classes[car.cls].health);
			});

	it('still hurts it driven hard into the trench’s wall on the ramp', () => {
		const car = CARS.sedan;
		const x = (m.x0 + m.x1) / 2;
		// Halfway up, across the lanes at 20 m/s toward the near wall.
		const start = parked(car, x, -9, t.z0 + 8, Math.PI, 20);
		const { d, bumps } = drive(start, car, 1, 60, () => false);
		expect(bumps).toBeGreaterThan(0);
		expect(d.health).toBeLessThan(DRIVE.classes.sedan.health);
	});
});

describe('a car up the terraces’ road ramps (#2410)', () => {
	const ramps = levelsOf(sim.layout).ramps.filter((r): r is Ramp => r.kind === 'road');
	it('the seed has a road ramp to climb', () => expect(ramps.length).toBeGreaterThan(0));
	for (const r of ramps.slice(0, 2))
		it(`climbs ${r.high}-up ramp at ${r.x0.toFixed(0)},${r.z0.toFixed(0)} whole in the sedan at full throttle`, () => {
			const car = CARS.sedan;
			const alongX = r.high === 'x0' || r.high === 'x1';
			const sign = r.high === 'x1' || r.high === 'z1' ? 1 : -1;
			const lo = Math.min(r.y0, r.y1),
				hi = Math.max(r.y0, r.y1);
			const cx = (r.x0 + r.x1) / 2,
				cz = (r.z0 + r.z1) / 2;
			const low = alongX
				? { x: sign > 0 ? r.x0 : r.x1, z: cz }
				: { x: cx, z: sign > 0 ? r.z0 : r.z1 };
			const heading = alongX ? Math.atan2(sign, 0) : Math.atan2(0, sign);
			const ax = alongX ? sign : 0,
				az = alongX ? 0 : sign;
			const start = parked(car, low.x - ax * 0.5, lo, low.z - az * 0.5, heading, 4);
			const high = alongX ? (sign > 0 ? r.x1 : r.x0) : sign > 0 ? r.z1 : r.z0;
			const { d, bumps } = drive(
				start,
				car,
				1,
				60 * 20,
				(d) => (alongX ? d.x : d.z) * sign > high * sign - 1
			);
			// At its top end (the ramp's high end may open on air, past it: not this test's).
			expect(d.y).toBeGreaterThan(hi - 0.5);
			expect(bumps).toBe(0);
			expect(d.health).toBe(DRIVE.classes.sedan.health);
		});
});
