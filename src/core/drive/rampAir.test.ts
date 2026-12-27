import { describe, expect, it } from 'vitest';
import { levelsOf } from '../city/levels';
import { citySim } from '../city/simCity';
import { simFootWorld } from '../city/simFoot';
import { defaultGrazeTuning as GRAZE } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import type { FootIntent, Pilot } from '../onfoot/pilot';
import { createPilot } from '../onfoot/pilot';
import type { FootSurroundings } from '../onfoot/exit';
import type { FootView } from '../onfoot/camera';
import { flightIn, walkSurface } from '../world/flight';
import { driveCamera } from './camera';
import { DRIVE, seatedPilot, STILL, stepDrive, type Drive, type DriveTuning } from './drive';
import { driveFence, fenceWorld } from './fence';
import { crawl, GAS } from './gasButton.checks';

/**
 * A car climbing a slope carries the upward speed the slope gives it (#3267),
 * and leaves the ground where the ground falls away faster than gravity pulls
 * it down. Each case checks first that it can: the same car does leave a ramp.
 */
const search = '?biome=city&cityseed=5';
const sim = citySim(search, 5, { lowPower: true, graze: GRAZE });
const world = simFootWorld(sim, search, true);
const fence = fenceWorld(driveFence(sim.layout));
const t = sim.layout.tunnel!;
const DT = STEP_MS / 1000;

const CARS = {
	small: { cls: 'car', hw: 0.99, hd: 2.25, h: 1.47 },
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

/** How a run left the ground at height `floor`: how high, how long, how far, how fast it went in. */
interface Hop {
	readonly height: number;
	readonly time: number;
	readonly distance: number;
	readonly speed: number;
	/** Every step of it in the air. */
	readonly steps: readonly Drive[];
	readonly bumps: number;
	readonly all: readonly Drive[];
}

/** What the driver holds, or does as it goes. */
type Hands = Partial<FootIntent> | ((d: Drive) => FootIntent);
/** The button feathered to hold `share` of the car's own top speed. */
const holding =
	(car: Car, share = 1) =>
	(d: Drive) =>
		crawl(d, share * DRIVE.classes[car.cls].top);

/** Drives until `done`, and reads its first stretch over `floor` (a slice of the walk surface is 4 cm). */
function run(
	d: Drive,
	car: Car,
	hands: Hands,
	floor: number,
	done: (d: Drive) => boolean,
	w: FootSurroundings = world,
	f: FootSurroundings | null = fence,
	tuning: DriveTuning = DRIVE
): Hop {
	const all = [d];
	let bumps = 0;
	for (let i = 0; i < 4800 && !done(d); i++) {
		const r = stepDrive(
			d,
			car,
			typeof hands === 'function' ? hands(d) : { ...STILL, ...hands },
			w,
			STEP_MS,
			tuning,
			f
		);
		d = r.drive;
		if (r.event.bump) bumps++;
		all.push(d);
	}
	expect(done(d), 'it got there').toBe(true);
	const up = (s: Drive) => s.y > floor + 0.005;
	const from = all.findIndex(up);
	if (from < 0) return { height: 0, time: 0, distance: 0, speed: 0, steps: [], bumps, all };
	let to = from;
	while (to < all.length && up(all[to]!)) to++;
	const steps = all.slice(from, to);
	const [a, b] = [all[from - 1]!, all[Math.min(to, all.length - 1)]!];
	return {
		height: Math.max(...steps.map((s) => s.y)) - floor,
		time: (to - from + 1) * DT,
		distance: Math.hypot(b.x - a.x, b.z - a.z),
		speed: Math.hypot(a.vx, a.vz),
		steps,
		bumps,
		all
	};
}

/** Up mouth `k`'s ramp and 40 m along the street past it. */
function tunnelRun(k: number, car: Car, intent: Hands, tuning = DRIVE): Hop {
	const m = t.mouths[k]!;
	const up = m.high === 'x0' ? -1 : 1;
	const top = m.high === 'x0' ? m.x0 : m.x1;
	const start = parked(car, m.portal - up * 60, t.road, (t.z0 + t.z1) / 2 + 6, Math.atan2(up, 0));
	return run(
		start,
		car,
		intent,
		0,
		(d) => up * (d.x - top) > 25 || (up * (d.x - top) > 8 && Math.hypot(d.vx, d.vz) < 0.1),
		world,
		fence,
		tuning
	);
}

const road: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
/** A 1:6 ramp up to a deck 3 m over the road, its top at z 0, as the city's are walked and driven. */
const rampUp = walkSurface(flightIn({ x0: -10, x1: 10, z0: -18, z1: 0 }, 'z1', 0, 3, 12, true));
const deck: Box = box({ x: 0, y: 1, z: 200 }, { x: 10, y: 2, z: 200 });
const flat = (...boxes: Box[]): FootSurroundings => ({ near: () => [road, ...boxes] });
/** Onto the deck at `speed`, the wheels as `intent` has them. */
const offRamp = (car: Car, speed: number, intent: Hands = {}) =>
	run(
		parked(car, 0, 0, -22, 0, speed),
		car,
		intent,
		3,
		(d) => d.z > 30,
		flat(...rampUp, deck),
		null
	);

describe('out of the tunnel at speed (#3267)', () => {
	for (const k of [0, 1])
		for (const [name, car] of Object.entries(CARS))
			for (const flatOut of [false, true])
				it(`mouth ${k}, the ${name} ${flatOut ? 'boosted' : 'at its top speed'}: the hop its speed gives, whole`, () => {
					const hop = tunnelRun(k, car, flatOut ? GAS : holding(car));
					const v = DRIVE.classes[car.cls].top * (flatOut ? DRIVE.boost.top : 1);
					// The ticket's table: a sixth of its speed, up, under its own gravity.
					const vy = v / 6;
					expect(hop.height).toBeGreaterThan(((vy * vy) / 40) * 0.8);
					expect(hop.height).toBeLessThan(((vy * vy) / 40) * 1.2);
					expect(hop.speed).toBeCloseTo(v, 0);
					expect(Math.abs(hop.time - vy / 10)).toBeLessThan(0.05);
					expect(Math.abs(hop.distance - (v * vy) / 10)).toBeLessThan(0.05 * v);
					expect(hop.bumps).toBe(0);
					expect(hop.all.at(-1)!.health).toBe(DRIVE.classes[car.cls].health);
				});

	it('at low speed it keeps to the road, where at its top speed it does not', () => {
		for (const car of Object.values(CARS)) {
			expect(tunnelRun(0, car, holding(car)).height).toBeGreaterThan(0.1);
			expect(tunnelRun(0, car, holding(car, 0.25)).height).toBe(0);
		}
	});

	it('never leaves the ramp itself, only its top', () => {
		const m = t.mouths[0]!;
		const top = m.high === 'x0' ? m.x0 : m.x1;
		const { all } = tunnelRun(0, CARS.small, GAS);
		const air = all.filter((d) => d.air);
		expect(air.length).toBeGreaterThan(20);
		for (const d of air)
			expect(Math.abs(d.x - m.portal)).toBeGreaterThan(Math.abs(top - m.portal) - 0.5);
	});

	it('the switch keeps it on the road', () => {
		expect(tunnelRun(0, CARS.small, GAS).height).toBeGreaterThan(0.3);
		expect(tunnelRun(0, CARS.small, GAS, { ...DRIVE, air: false }).height).toBe(0);
	});
});

describe('what lifts a car, and what does not (#3267)', () => {
	it('any road ramp does: up a terrace’s, off its top', () => {
		const r = levelsOf(sim.layout).ramps.find((q) => q.kind === 'road')!;
		const boxes = walkSurface(
			flightIn(r, r.high, r.y0, r.y1, Math.round((r.y1 - r.y0) / r.riser), true)
		);
		const alongX = r.high[0] === 'x';
		const sign = r.high[1] === '1' ? 1 : -1;
		const [cx, cz] = [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
		const heading = alongX ? Math.atan2(sign, 0) : Math.atan2(0, sign);
		const [ax, az] = alongX ? [sign, 0] : [0, sign];
		const half = (alongX ? r.x1 - r.x0 : r.z1 - r.z0) / 2;
		const start = parked(CARS.small, cx - ax * (half + 4), r.y0, cz - az * (half + 4), heading, 24);
		const past = (d: Drive) => (d.x - cx) * ax + (d.z - cz) * az - half;
		// Its top end open: the street far under it.
		const hop = run(
			start,
			CARS.small,
			holding(CARS.small),
			r.y1,
			(d) => past(d) > 5,
			flat(...boxes),
			null
		);
		expect(hop.height).toBeGreaterThan(0.25);
		expect(hop.steps.every((d) => d.air)).toBe(true);
	});

	it('a kerb, a sidewalk or rubble does not, at a speed that leaves a ramp', () => {
		const slab = (z0: number, z1: number, top: number) =>
			box({ x: 0, y: top / 2, z: (z0 + z1) / 2 }, { x: 10, y: top / 2, z: (z1 - z0) / 2 });
		// Uneven lumps, each a kerb high at most, as a fallen front lies.
		const rubble = [0.2, 0.4, 0.3, 0.45, 0.35, 0.42, 0.3].map((h, i) =>
			slab(i * 0.9, i * 0.9 + 0.7, h)
		);
		const grounds = {
			kerb: [slab(0, 0.3, 0.15)],
			sidewalk: [slab(0, 200, 0.15)],
			steps: [slab(0, 200, 0.15), slab(1.5, 200, 0.3), slab(3, 200, 0.45)],
			rubble
		};
		for (const car of Object.values(CARS)) {
			const v = DRIVE.classes[car.cls].top;
			expect(offRamp(car, v).height).toBeGreaterThan(0.1);
			for (const [name, boxes] of Object.entries(grounds)) {
				const w = flat(...boxes);
				const over = run(
					parked(car, 0, 0, -10, 0, v),
					car,
					holding(car),
					5,
					(d) => d.z > 20,
					w,
					null
				);
				const highest = Math.max(...boxes.map((b) => b.center.y + b.half.y));
				expect(
					over.all.some((d) => d.air),
					`${car.cls} over the ${name}`
				).toBe(false);
				expect(Math.max(...over.all.map((d) => d.y)), name).toBeLessThanOrEqual(highest + 1e-6);
			}
		}
	});
});

describe('in the air (#3267)', () => {
	const hop = () => offRamp(CARS.small, 24, GAS);

	it('the wheels do nothing until it lands: no pull, no brake, no steering, no grip', () => {
		const w = flat(...rampUp, deck);
		const { steps } = hop();
		expect(steps.length).toBeGreaterThan(15);
		// Sliding a little sideways as it leaves, then everything the driver has.
		const from = { ...steps[1]!, vx: 2 };
		for (const hands of [
			{ forward: 0, right: 1, gas: true },
			{ forward: -1, right: -1 }
		]) {
			let d: Drive = from;
			for (let i = 0; i < 10; i++) {
				const r = stepDrive(d, CARS.small, { ...STILL, ...hands }, w, STEP_MS);
				d = r.drive;
				expect([d.vx, d.vz, d.heading, d.gas]).toEqual([from.vx, from.vz, from.heading, 0]);
				expect(r.event).toEqual({ slide: 0 });
			}
			// Down again, they bite.
			while (d.air) d = stepDrive(d, CARS.small, { ...STILL, ...hands }, w, STEP_MS).drive;
			for (let i = 0; i < 10; i++)
				d = stepDrive(d, CARS.small, { ...STILL, ...hands }, w, STEP_MS).drive;
			expect(d.heading).not.toBe(from.heading);
			expect(d.vx).not.toBe(from.vx);
			if (hands.forward < 0) expect(d.vz).toBeLessThan(from.vz - 1);
		}
	});

	it('lands on its wheels without a snap, and rolls on', () => {
		const { all, steps } = hop();
		expect(steps.length).toBeGreaterThan(15);
		const drawn = all.map((d) => d.y + (d.tilt?.lift ?? 0));
		const end = all.indexOf(steps.at(-1)!);
		// The body turns level over the hop: near its wheels as it comes down, never flipped to them.
		expect(Math.abs(all[end]!.tilt!.pitch)).toBeLessThan(0.06);
		for (let i = 1; i < all.length; i++) {
			const [a, b] = [all[i - 1]!.tilt, all[i]!.tilt];
			expect(Math.abs((b?.pitch ?? 0) - (a?.pitch ?? 0))).toBeLessThan(0.05);
			// No faster than its own fall or climb: 30 m/s up 1:6 is 8 cm a step, and leaving it takes up the 5 its springs held.
			expect(Math.abs(drawn[i]! - drawn[i - 1]!), `step ${i}`).toBeLessThan(0.14);
		}
		// At rest on the deck: level, its wheels on it, not a second bounce.
		expect(all.slice(end + 2).every((d) => d.y === 3 && !d.air)).toBe(true);
		expect(Math.abs(drawn.at(-1)! - 3)).toBeLessThan(0.01);
	});

	it('the camera follows the hop, smoothly', () => {
		const { all, steps } = hop();
		expect(steps.length).toBeGreaterThan(15);
		let pilot: Pilot = { ...createPilot({ x: 0, y: 0, z: -22 }, 0), facing: 0, yaw: 0 };
		let view: FootView | null = null;
		const eye: number[] = [];
		for (const d of all) {
			pilot = seatedPilot(pilot, d, STILL);
			view = driveCamera(pilot, view, STEP_MS, []);
			eye.push(view.eye.y);
		}
		const jolts = eye.slice(2).map((y, i) => Math.abs(y - 2 * eye[i + 1]! + eye[i]!));
		expect(Math.max(...jolts)).toBeLessThan(0.012);
		expect(Math.max(...eye)).toBeGreaterThan(eye.at(-1)! + 0.1);
	});

	it('driven off a ledge, it is in the air until it lands', () => {
		const w = flat(deck);
		const d = run(
			parked(CARS.small, 0, 3, 1.5, Math.PI, 12),
			CARS.small,
			{ gas: true, right: 1 },
			99,
			(s) => s.y === 0,
			w,
			null
		).all;
		const air = d.filter((s) => s.air);
		expect(air.length).toBeGreaterThan(20);
		expect(new Set(air.map((s) => s.heading)).size).toBe(1);
		expect(d.at(-1)!.y).toBe(0);
	});
});
