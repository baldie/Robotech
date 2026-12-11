/**
 * A Battloid flips a car onto its side for cover (#704). The car rolls about
 * its far edge, away from the machine, and stays; kneeling right behind it,
 * the machine is hidden from the intruder's eyes and its rounds, by the
 * rules AI and the learned mind alike. An upright car hides nothing, and
 * stood up behind a flipped one the machine is in the open again.
 */
import { describe, expect, it } from 'vitest';
import type { Placement } from '../city/dressing';
import type { CityLayout } from '../city/layout';
import { itemSize } from '../city/kits';
import { DEATH, fireOnMachine, type Kneeling } from '../death/death';
import { clearLine, sees } from '../guide/alert';
import { roamWorld, through, type RoamShot } from '../guide/roam';
import { actorsOf } from '../mind/learned';
import { createBody, look, onTarget } from '../mind/regult';
import { mindWorld } from '../mind/world';
import { lookRotation } from '../mission/sequencer';
import type { Vec3 } from '../math';
import { defaultCoverTuning } from './cover';
import {
	cancelFlip,
	carToFlip,
	defaultFlipTuning as t,
	flipAngle,
	flipMs,
	flipped,
	flippedAhead,
	flipSettled,
	lyingBox,
	pickFlipCar,
	shelteredFrom,
	shelters,
	writeFlip,
	type CarFlip
} from './flipCar';
import { defaultBattloidTuning } from './mode';

/** An empty city: no building in the way of anything. */
const layout = {
	seed: 1,
	streets: [],
	buildings: [],
	open: [],
	props: [],
	bridges: [],
	signs: [],
	gantries: [],
	awnings: [],
	highway: null
} as unknown as CityLayout;
const roam = roamWorld(layout, []);
const minds = mindWorld(layout);

/** A coupe parked on the street at x 10, its length along z. */
const car: Placement = { item: 'car4/coupe', x: 10, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 };
const cars = [car];
/** The machine 4 m off the car's +x side, facing it (-x); the intruder 160 m beyond the car. */
const soles = { x: 14, y: 0, z: 0 };
const kneeling = { ...soles, y: defaultCoverTuning.footHeight };
const standing = { ...soles, y: defaultBattloidTuning.footHeight };
const nose = { x: -1, y: 0, z: 0 };
const eye = { x: -150, y: 15, z: 0 };
const toward = lookRotation({ x: 1, y: 0, z: 0 });

const over: CarFlip = { car: 0, side: -1, at: 0 };
const done = flipMs(t);

describe('the flip (#704)', () => {
	it('ships standard, with ?flipcar=off the kill switch', () => {
		expect(pickFlipCar('')).toBe(true);
		expect(pickFlipCar('?flipcar=off')).toBe(false);
	});

	it('braces, lifts and shoves: still through the brace, on its side at the end', () => {
		expect(flipAngle(over, t.braceMs, t)).toBe(0);
		const lifted = flipAngle(over, t.braceMs + t.liftMs, t);
		expect(lifted).toBeCloseTo(t.liftAngle, 6);
		expect(flipAngle(over, t.braceMs + t.liftMs / 2, t)).toBeLessThan(lifted);
		expect(flipAngle(over, done, t)).toBeCloseTo(Math.PI / 2, 6);
		expect(flipped(over, done - 1, t)).toBe(false);
		expect(flipped(over, done, t)).toBe(true);
		// It takes a beat: weight over speed (David).
		expect(done).toBeGreaterThanOrEqual(1200);
	});

	it('cancelled before it tips, the car drops back onto its wheels', () => {
		const at = t.braceMs + t.liftMs / 2;
		expect(flipAngle(over, at, t)).toBeLessThan(t.tip);
		const back = cancelFlip(over, at, t);
		expect(back.back).toBe(at);
		expect(flipAngle(back, at, t)).toBeCloseTo(flipAngle(over, at, t), 6);
		expect(flipAngle(back, at + t.backMs, t)).toBe(0);
		expect(flipSettled(back, at + t.backMs, t)).toBe(true);
		expect(flipped(back, done * 2, t)).toBe(false);
	});

	it('cancelled once it is past tipping, it goes over anyway', () => {
		const late = t.braceMs + t.liftMs + 1;
		expect(cancelFlip(over, late, t)).toBe(over);
	});

	it('rolls about its far edge onto its side, where its box says it lies', () => {
		const m = new Float32Array(16);
		writeFlip(m, 0, car, -1, Math.PI / 2);
		const [w, h, d] = itemSize(car.item);
		const lying = lyingBox(car, -1);
		// Every corner of the car's own box lands inside the lying box.
		for (const x of [-w / 2, w / 2])
			for (const y of [0, h])
				for (const z of [-d / 2, d / 2]) {
					const p = {
						x: x * m[0]! + y * m[4]! + z * m[8]! + m[12]!,
						y: x * m[1]! + y * m[5]! + z * m[9]! + m[13]!,
						z: x * m[2]! + y * m[6]! + z * m[10]! + m[14]!
					};
					expect(Math.abs(p.x - lying.center.x)).toBeLessThanOrEqual(lying.half.x + 1e-5);
					expect(Math.abs(p.y - lying.center.y)).toBeLessThanOrEqual(lying.half.y + 1e-5);
					expect(Math.abs(p.z - lying.center.z)).toBeLessThanOrEqual(lying.half.z + 1e-5);
					expect(p.y).toBeGreaterThanOrEqual(-1e-5);
				}
		// Away from the machine, its roof toward the foe, no taller than it was wide.
		expect(lying.center.x).toBeLessThan(car.x);
		expect(lying.half.y * 2).toBeCloseTo(w, 6);
	});

	it('at no roll, it is the parked car', () => {
		const m = new Float32Array(16);
		writeFlip(m, 0, { ...car, yaw: 0.7 }, 1, 0);
		expect(m[5]).toBeCloseTo(1, 6);
		expect(m[12]).toBeCloseTo(car.x, 6);
		expect(m[13]).toBeCloseTo(0, 6);
		expect(m[0]).toBeCloseTo(Math.cos(0.7), 6);
	});
});

describe('which car Use flips (#704)', () => {
	it('the one in front, rolled away from the machine', () => {
		expect(carToFlip(cars, [], kneeling, 0, nose, t)).toMatchObject({ car: 0, side: -1 });
		const other = { ...soles, x: 6 };
		expect(carToFlip(cars, [], { ...other, y: 7 }, 0, { x: 1, y: 0, z: 0 }, t)).toMatchObject({
			side: 1
		});
	});

	it('not one behind it, out of reach, on a deck overhead, or already flipped', () => {
		expect(carToFlip(cars, [], kneeling, 0, { x: 1, y: 0, z: 0 }, t)).toBeNull();
		expect(carToFlip(cars, [], { ...kneeling, x: 40 }, 0, nose, t)).toBeNull();
		expect(carToFlip([{ ...car, y: 8 }], [], kneeling, 0, nose, t)).toBeNull();
		expect(carToFlip(cars, [over], kneeling, 0, nose, t)).toBeNull();
	});

	it('a car it flipped, faced, is cover to take again', () => {
		expect(flippedAhead(cars, [over], done, kneeling, 0, nose, t)).not.toBeNull();
		expect(flippedAhead(cars, [over], done - 1, kneeling, 0, nose, t)).toBeNull();
		expect(flippedAhead(cars, [over], done, kneeling, 0, { x: 1, y: 0, z: 0 }, t)).toBeNull();
	});
});

/** The shelters for the machine at `at` with these flips, once they have landed. */
const behind = (flips: CarFlip[], at: Vec3) => shelters(cars, flips, done, at, 0, t);

/** A round from the intruder at the machine, stopped by the city as guide/roam stops one. */
const round = (at: Vec3): RoamShot => ({
	from: eye,
	to: through(roam, eye, at, 300),
	travelMs: 100,
	lands: 'world',
	kind: 'pulse'
});
/** Kneeling as core/run's `kneeling` builds it: the city's line, and the cars' shelters. */
const cover = (at: Vec3, flips: CarFlip[]): Kneeling => {
	const boxes = behind(flips, at);
	return {
		clear: (from) => clearLine(roam, from, at) && !shelteredFrom(boxes, from, at),
		...(boxes.length ? { behind: (from: Vec3) => shelteredFrom(boxes, from, at) } : {})
	};
};

describe('a flipped car hides a kneeling Battloid (#704)', () => {
	it('from the rules AI: seen behind the upright car, hidden behind the flipped one', () => {
		const quarry = (position: Vec3, flips: CarFlip[]) => ({
			position,
			afoot: false,
			behind: behind(flips, position)
		});
		expect(sees(roam, eye, toward, quarry(kneeling, []))).toBe(true);
		expect(sees(roam, eye, toward, quarry(kneeling, [over]))).toBe(false);
		// Still mid-flip, it is not cover yet.
		expect(shelters(cars, [over], done - 100, kneeling, 0, t)).toEqual([]);
	});

	it('stood up behind it, the machine is in the open', () => {
		expect(
			sees(roam, eye, toward, {
				position: standing,
				afoot: false,
				behind: behind([over], standing)
			})
		).toBe(true);
	});

	it('from its rounds: an upright car stops nothing, the flipped one stops them', () => {
		const shot = round(kneeling);
		expect(fireOnMachine([shot], [], kneeling, DEATH, cover(kneeling, [])).damage).toBeGreaterThan(
			0
		);
		expect(fireOnMachine([shot], [], kneeling, DEATH, cover(kneeling, [over])).damage).toBe(0);
	});

	it('and from a shell bursting on its far side', () => {
		const shell = { x: 6, y: 3, z: 0 };
		expect(fireOnMachine([], [shell], kneeling, DEATH, cover(kneeling, [])).damage).toBeGreaterThan(
			0
		);
		expect(fireOnMachine([], [shell], kneeling, DEATH, cover(kneeling, [over])).damage).toBe(0);
	});

	it('only from the side the car is on: from behind the machine it is in the open', () => {
		const back = { x: 170, y: 15, z: 0 };
		const shot: RoamShot = {
			...round(kneeling),
			from: back,
			to: through(roam, back, kneeling, 300)
		};
		expect(
			fireOnMachine([shot], [], kneeling, DEATH, cover(kneeling, [over])).damage
		).toBeGreaterThan(0);
	});

	it('a car flipped down the street shelters nothing here', () => {
		const far = { ...kneeling, x: 40 };
		expect(behind([over], far)).toEqual([]);
	});

	it('from the learned mind: in sight and on target behind the upright car, neither behind the flipped one', () => {
		const regult = createBody(eye.x, 13, eye.z, Math.PI / 2);
		const machine = (flips: CarFlip[]) =>
			actorsOf({
				position: kneeling,
				afoot: false,
				forward: nose,
				behind: behind(flips, kneeling)
			});
		expect(look(regult, minds, machine([]), []).saw).not.toBeNull();
		expect(onTarget(regult, minds, machine([])[0]!)).toBe(true);
		expect(look(regult, minds, machine([over]), []).saw).toBeNull();
		expect(onTarget(regult, minds, machine([over])[0]!)).toBe(false);
	});
});
