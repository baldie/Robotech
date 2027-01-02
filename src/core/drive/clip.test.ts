// Forgiving car clips and tuned head-on crash cost (#4576): clipping a corner
// of a parked car, lamp post or tree scrapes past smoothly regardless of
// sub-step phase, and a head-on costs ~1.75 of a small car's 3 hits at full
// speed (surviving one head-on into a parked van).
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import type { Placement } from '../city/dressing';
import { citySim } from '../city/simCity';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData } from '../net';
import { code } from '../players/hands.checks';
import { apart, carIn } from '../net/mp/carPages.checks';
import { kit as mpKit, pages, rules as mpRules } from '../net/mp/sharedCars.checks';
import {
	boardCar,
	boosted,
	carsWorld,
	DRIVE,
	drivableCars,
	STILL,
	stepDrive,
	withMoved,
	type CarClass,
	type Drive,
	type DriveScrape,
	type DriveTuning,
	type MovedCar
} from './drive';
import { nearCars, shoveCars, slideCars } from './impact';

const at = (item: Placement['item'], x: number, z: number, yaw = 0): Placement => ({
	item,
	x,
	y: 0,
	z,
	yaw,
	scale: 1,
	prop: 0
});
const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const openStreet: FootSurroundings = { near: () => [street] };
const whole = () => 'whole' as const;

const HATCH = at('rivercars/hatch', 0, 0);

/** Small car clipping a parked hatch at `lat` m lateral overlap and `off` m sub-step offset. */
function runCarClip(
	lat: number,
	off: number,
	speed = 30,
	tuning: DriveTuning = DRIVE,
	targetItem: Placement['item'] = 'rivercars/hatch'
) {
	const cars = drivableCars([HATCH, at(targetItem, 0, 20)]);
	const a = cars[0]!;
	const b = cars[1]!;
	const startZ = 20 - a.hd - b.hd - off;
	const startX = a.hw + b.hw - lat;
	let d: Drive = {
		...boardCar({ car: a, runs: true }, [], tuning),
		x: startX,
		z: startZ,
		heading: 0,
		vx: 0,
		vz: speed
	};
	let moved: readonly MovedCar[] | undefined = [];
	const scrapes: DriveScrape[] = [];
	let maxBump = 0;
	for (let i = 0; i < 60; i++) {
		const others = nearCars(cars, moved, whole, d, 12, tuning);
		const open = carsWorld(openStreet, cars, moved, [d.id, ...others.map((o) => o.car.id)]);
		const ran = stepDrive(d, a, STILL, open, STEP_MS, tuning);
		const hit = shoveCars(ran.drive, a, others, tuning, d);
		d = hit.drive;
		for (const m of hit.struck) moved = withMoved(moved, m);
		maxBump = Math.max(maxBump, ran.event.bump ?? 0, hit.bump ?? 0);
		const sc = (hit as { scrape?: DriveScrape }).scrape ?? ran.event.scrape;
		if (sc) scrapes.push(sc);
		moved = slideCars(moved, cars, openStreet, d.id, STEP_MS, tuning);
	}
	const struck = moved?.find((m) => m.id === 1);
	return {
		d,
		healthLost: tuning.classes.car.health - d.health,
		vz: d.vz,
		z: d.z,
		bMove: struck ? Math.hypot(struck.x, struck.z - 20) : 0,
		bSpin: struck ? Math.abs(struck.heading) : 0,
		scrapes,
		maxBump
	};
}

/** Small car clipping a narrow post or tree box (`half` m half-width, `h` m tall). */
function runPostClip(lat: number, off: number, half: number, h: number, speed = 30) {
	const cars = drivableCars([HATCH]);
	const a = cars[0]!;
	const post = box({ x: 0, y: h / 2, z: 20 }, { x: half, y: h / 2, z: half });
	const world: FootSurroundings = { near: () => [street, post] };
	const startZ = 20 - half - a.hd - off;
	const startX = a.hw + half - lat;
	let d: Drive = {
		...boardCar({ car: a, runs: true }, []),
		x: startX,
		z: startZ,
		heading: 0,
		vx: 0,
		vz: speed
	};
	const scrapes: DriveScrape[] = [];
	let maxBump = 0;
	for (let i = 0; i < 60; i++) {
		const ran = stepDrive(d, a, STILL, world, STEP_MS);
		d = ran.drive;
		maxBump = Math.max(maxBump, ran.event.bump ?? 0);
		if (ran.event.scrape) scrapes.push(ran.event.scrape);
	}
	return {
		d,
		healthLost: DRIVE.classes.car.health - d.health,
		vz: d.vz,
		z: d.z,
		scrapes,
		maxBump
	};
}

/** Head-on collision at each car class's flat-out (boosted) top speed into a wall or a parked van. */
function runHeadOn(
	item: Placement['item'],
	into: 'wall' | 'van',
	tuning: DriveTuning = DRIVE
): { healthLost: number; dead: boolean; health: number; top: number } {
	const list = into === 'van' ? [at(item, 0, 0), at('rivercars/van', 0, 20)] : [at(item, 0, 0)];
	const cars = drivableCars(list);
	const a = cars[0]!;
	const top = boosted(tuning.classes[a.cls], 1, tuning).top;
	const wall = box({ x: 0, y: 2, z: 21 }, { x: 50, y: 2, z: 1 });
	const base: FootSurroundings = into === 'wall' ? { near: () => [street, wall] } : openStreet;
	const startZ = into === 'van' ? 20 - a.hd - cars[1]!.hd - 0.2 : 20 - a.hd - 0.2;
	let d: Drive = {
		...boardCar({ car: a, runs: true }, [], tuning),
		x: 0,
		z: startZ,
		heading: 0,
		vx: 0,
		vz: top
	};
	let moved: readonly MovedCar[] | undefined = [];
	for (let i = 0; i < 60; i++) {
		const others = into === 'van' ? nearCars(cars, moved, whole, d, 12, tuning) : [];
		const open =
			into === 'van' ? carsWorld(base, cars, moved, [d.id, ...others.map((o) => o.car.id)]) : base;
		const ran = stepDrive(d, a, STILL, open, STEP_MS, tuning);
		const hit = others.length ? shoveCars(ran.drive, a, others, tuning, d) : null;
		d = hit?.drive ?? ran.drive;
		for (const m of hit?.struck ?? []) moved = withMoved(moved, m);
		moved = slideCars(moved, cars, base, d.id, STEP_MS, tuning);
	}
	return {
		healthLost: tuning.classes[a.cls].health - d.health,
		dead: d.dead,
		health: d.health,
		top
	};
}

describe('car corner clips and head-on crash cost (#4576)', () => {
	const hatchHw = drivableCars([HATCH])[0]!.hw;
	const overlaps = [0.03, 0.05, 0.1, 0.2, 0.3, 0.45, 0.6, 0.75, 0.9, hatchHw];
	const offsets = [0.02, 0.12, 0.25, 0.37, 0.48];

	it('parked car clips rise smoothly from a scrape to a crash across overlaps and sub-step offsets', () => {
		const means: { lat: number; hl: number; vz: number; bMove: number; bSpin: number }[] = [];
		for (const lat of overlaps) {
			const runs = offsets.map((off) => runCarClip(lat, off));
			const hls = runs.map((r) => r.healthLost);
			const vzs = runs.map((r) => r.vz);
			// Same result whatever the sub-step offset.
			expect(Math.max(...hls) - Math.min(...hls), `lat=${lat} health spread`).toBeLessThan(0.05);
			expect(Math.max(...vzs) - Math.min(...vzs), `lat=${lat} speed spread`).toBeLessThan(0.2);
			means.push({
				lat,
				hl: hls.reduce((s, v) => s + v, 0) / hls.length,
				vz: vzs.reduce((s, v) => s + v, 0) / vzs.length,
				bMove: runs[0]!.bMove,
				bSpin: runs[0]!.bSpin
			});
			// A corner clip scrapes past with sparks, nudging and turning the parked car.
			if (lat >= 0.05 && lat <= 0.3) {
				for (const r of runs) {
					expect(r.z, `lat=${lat} slides past`).toBeGreaterThan(30);
					expect(r.vz, `lat=${lat} keeps driving`).toBeGreaterThan(20);
					expect(r.healthLost, `lat=${lat} loses a little health`).toBeGreaterThan(0.02);
					expect(r.healthLost, `lat=${lat} not a head-on`).toBeLessThan(0.8);
					expect(r.bMove, `lat=${lat} nudges parked car`).toBeGreaterThan(0.05);
					expect(r.bSpin, `lat=${lat} turns parked car`).toBeGreaterThan(0.02);
					expect(r.scrapes.length, `lat=${lat} leaves scrape sparks`).toBeGreaterThan(0);
				}
			}
		}
		// Smooth monotonic rise in damage and slowdown with no jumps.
		for (let i = 1; i < means.length; i++) {
			const prev = means[i - 1]!;
			const cur = means[i]!;
			expect(cur.hl, `hl monotonic ${prev.lat}->${cur.lat}`).toBeGreaterThanOrEqual(prev.hl - 1e-6);
			expect(cur.hl - prev.hl, `no hl jump ${prev.lat}->${cur.lat}`).toBeLessThan(0.45);
			expect(cur.vz, `vz monotonic ${prev.lat}->${cur.lat}`).toBeLessThanOrEqual(prev.vz + 1e-6);
			expect(prev.vz - cur.vz, `no vz jump ${prev.lat}->${cur.lat}`).toBeLessThan(5);
		}
		// Full half-width overlap reaches a real head-on (~1.75 hits).
		expect(means.at(-1)!.hl).toBeCloseTo(1.75, 1);
	});

	it('lamp posts and trees glance away on a corner clip and stop square on, independent of sub-step offset', () => {
		for (const [label, half, h] of [
			['lamp post', 0.2, 4],
			['tree', 0.35, 3]
		] as const) {
			const means: { lat: number; hl: number; vz: number; z: number }[] = [];
			for (const lat of overlaps) {
				const runs = offsets.map((off) => runPostClip(lat, off, half, h));
				const hls = runs.map((r) => r.healthLost);
				const vzs = runs.map((r) => r.vz);
				expect(
					Math.max(...hls) - Math.min(...hls),
					`${label} lat=${lat} health spread`
				).toBeLessThan(0.05);
				expect(
					Math.max(...vzs) - Math.min(...vzs),
					`${label} lat=${lat} speed spread`
				).toBeLessThan(0.2);
				means.push({
					lat,
					hl: hls.reduce((s, v) => s + v, 0) / hls.length,
					vz: vzs.reduce((s, v) => s + v, 0) / vzs.length,
					z: runs[0]!.z
				});
				if (lat >= 0.05 && lat <= 0.2) {
					for (const r of runs) {
						expect(r.z, `${label} lat=${lat} glances past`).toBeGreaterThan(30);
						expect(r.vz, `${label} lat=${lat} keeps driving`).toBeGreaterThan(14);
						expect(r.healthLost, `${label} lat=${lat} light damage`).toBeGreaterThan(0.02);
						expect(r.healthLost, `${label} lat=${lat} not a head-on`).toBeLessThan(0.6);
						expect(r.scrapes.length, `${label} lat=${lat} sparks`).toBeGreaterThan(0);
					}
				}
			}
			for (let i = 1; i < means.length; i++) {
				const prev = means[i - 1]!;
				const cur = means[i]!;
				expect(cur.hl, `${label} hl monotonic`).toBeGreaterThanOrEqual(prev.hl - 1e-6);
				expect(cur.hl - prev.hl, `${label} no hl jump`).toBeLessThan(0.45);
				expect(cur.vz, `${label} vz monotonic`).toBeLessThanOrEqual(prev.vz + 1e-6);
			}
			// Square on: stops short of the post/tree with a full head-on hit (~1.75).
			const square = means.at(-1)!;
			expect(square.z, `${label} stops square on`).toBeLessThan(20);
			expect(square.vz, `${label} stopped`).toBeLessThanOrEqual(0.1);
			expect(square.hl, `${label} square-on cost`).toBeCloseTo(1.75, 1);
		}
	});

	it('holds the head-on cost of each car size into a wall and into a parked van', () => {
		const sizes: readonly [CarClass, Placement['item'], number, number][] = [
			['car', 'rivercars/hatch', 1.75, 2.47],
			['sedan', 'rivercars/sedan', 1.5, 1.89],
			['van', 'rivercars/van', 1.0, 1.0]
		];
		for (const [cls, item, wallCost, vanCost] of sizes) {
			const wall = runHeadOn(item, 'wall');
			expect(wall.healthLost, `${cls} into wall`).toBeCloseTo(wallCost, 1);
			expect(wall.dead, `${cls} survives one wall head-on`).toBe(false);
			const van = runHeadOn(item, 'van');
			expect(van.healthLost, `${cls} into parked van`).toBeCloseTo(vanCost, 1);
			expect(van.dead, `${cls} survives one parked van head-on`).toBe(false);
		}
		// Two full-speed wall head-ons kill a small car (1.75 * 2 > 3).
		expect(runHeadOn('rivercars/hatch', 'wall').healthLost * 2).toBeGreaterThan(
			DRIVE.classes.car.health
		);
	});

	it('?carclip=off brings back today’s crashes while default enables the new clip rules', () => {
		const baseData = cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: false });
		const sim = citySim('?cityseed=5', 5, { lowPower: false, graze: baseData.graze });
		const mkRules = (search: string) =>
			buildCityRules(
				cityRulesData(`?cityseed=5${search}`, { seed: 5, lowPower: false, arrival: false }),
				code,
				{ sim }
			);
		const modern = mkRules('').drive!.tuning;
		const legacy = mkRules('&carclip=off').drive!.tuning;

		// Default: 30 cm clip scrapes past, wall head-on costs ~1.75 hits.
		const modernClip = runCarClip(0.3, 0.35, 30, modern);
		expect(modernClip.vz).toBeGreaterThan(20);
		expect(modernClip.healthLost).toBeLessThan(0.8);
		expect(runHeadOn('rivercars/hatch', 'wall', modern).healthLost).toBeCloseTo(1.75, 1);

		// ?carclip=off: same 30 cm clip at off=0.35 is today's full 2.33-hit head-on, and a parked van kills at once.
		const legacyClip = runCarClip(0.3, 0.35, 30, legacy);
		expect(legacyClip.healthLost).toBeCloseTo(2.33, 1);
		expect(legacyClip.vz).toBeLessThan(12);
		expect(runHeadOn('rivercars/hatch', 'wall', legacy).healthLost).toBeCloseTo(2.33, 1);
		expect(runHeadOn('rivercars/hatch', 'van', legacy).dead).toBe(true);
	});

	it('a friend in the same world sees the same clipped crash', () => {
		const s = pages.session();
		const d = s.a.run.drive!;
		const driven = mpKit.cars[d.id]!;
		const other = mpKit.cars.find((c) => c.id !== d.id && c.cls === 'van')!;
		const startHp = DRIVE.classes[d.cls].health;
		// Place a parked van 16 m ahead overlapping by 25 cm on the left (road-side) corner so flooring it clips at speed.
		const ahead = 16;
		const side = -(driven.hw + other.hw - 0.25);
		const fx = Math.sin(d.heading),
			fz = Math.cos(d.heading);
		const rx = Math.cos(d.heading),
			rz = -Math.sin(d.heading);
		const put = {
			id: other.id,
			x: d.x + fx * ahead + rx * side,
			y: d.y,
			z: d.z + fz * ahead + rz * side,
			heading: d.heading,
			health: DRIVE.classes.van.health,
			dead: false
		};
		s.a.run = s.a.net.act(s.a.run, { kind: 'cars', cars: [put] }, mpRules);
		// Floor it through the clip, then coast to rest.
		s.a.hands = (r, t) => (r.drive && t < 110 ? { foot: { gas: true } } : {});
		s.run(420);
		// Driver clipped past alive with light scrape damage (not today's head-on crash or zero-touch skip).
		const end = s.a.run.drive!;
		const lost = startHp - end.health;
		const past = (end.x - d.x) * fx + (end.z - d.z) * fz;
		expect(end.dead).toBe(false);
		expect(past).toBeGreaterThan(ahead + 10);
		expect(lost).toBeGreaterThan(0.05);
		expect(lost).toBeLessThan(0.45);
		// Parked van was nudged and turned, and the friend's page matches.
		const mine = carIn(s.a.run, other.id)!;
		const theirs = carIn(s.b.run, other.id)!;
		expect(apart(mine, put)).toBeGreaterThan(0.3);
		expect(Math.abs(mine.heading - put.heading)).toBeGreaterThan(0.04);
		expect(apart(mine, theirs)).toBeLessThan(0.002);
		expect(theirs.heading).toBeCloseTo(mine.heading, 2);
		expect(theirs.health).toBeCloseTo(mine.health, 2);
		// Friend also sees the driver's car with matching health.
		const driverSeen = carIn(s.b.run, d.id)!;
		expect(driverSeen.health).toBeCloseTo(end.health, 2);
	});
});
